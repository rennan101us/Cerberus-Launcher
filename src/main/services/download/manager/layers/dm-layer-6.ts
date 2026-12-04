import { getResourceIdentityState, readRangeState, savedRangeBytes } from "../../range-download-state";
import { DownloadError } from "@shared";
import type { Download } from "@types";
import { RealDebridClient } from "../../real-debrid";
import path from "node:path";
import fs from "node:fs";
import { downloadsSublevel } from "@main/level";
import { AllDebridClient } from "../../all-debrid";
import { getMultipartFolderName } from "../../download-parts";
import { assertMultipartHosterDownloadsEnabled } from "../../multipart-hoster-feature";
import { type JsBatchEntry, type JsBatchState, type JsDownloadOptions } from "../download-manager-types";
import { DownloadManagerLayer5 } from "./dm-layer-5";

export class DownloadManagerLayer6 extends DownloadManagerLayer5 {
  protected static async prepareHosterPartsBatch(
    download: Download,
    downloadId: string,
    preparedOptions: JsDownloadOptions | null
  ): Promise<JsBatchState> {
    await assertMultipartHosterDownloadsEnabled();
    const parts = download.parts!;
    const savedPaths = new Map(
      download.files?.map((file) => [file.index, file.path])
    );
    const filenameHints = parts.map((uri) => this.extractFilename(uri));
    let firstPartOptions = preparedOptions;
    let firstPartFilename = filenameHints[0];
    let rootFolderName = download.folderName;
    if (!rootFolderName) {
      if (!firstPartFilename && !firstPartOptions) {
        firstPartOptions = await this.getJsDownloadOptions({
          ...download,
          folderName: null,
        });
      }
      if (!firstPartFilename && firstPartOptions) {
        firstPartFilename = await this.resolvePartFilename(firstPartOptions);
      }
      if (!firstPartFilename) {
        throw new Error("The first download part has no file name.");
      }
      rootFolderName = this.sanitizeFilename(
        getMultipartFolderName(firstPartFilename)
      );
    }

    const entries: JsBatchEntry[] = parts.map((uri, index) => {
      const hint = filenameHints[index];
      return {
        url: uri,
        filename:
          savedPaths.get(index) ||
          (hint ? `${rootFolderName}/${this.sanitizeFilename(hint)}` : ""),
        fileIndex: index,
        resourceId: uri,
      };
    });
    if (firstPartOptions) {
      entries[0].preparedLink = {
        url: firstPartOptions.url,
        resolvedAt: Date.now(),
      };
      entries[0].headers = firstPartOptions.headers;
      if (!entries[0].filename) {
        firstPartFilename ??= await this.resolvePartFilename(firstPartOptions);
        if (firstPartFilename) {
          entries[0].filename = `${rootFolderName}/${this.sanitizeFilename(firstPartFilename)}`;
        }
      }
    }
    this.assertUniqueHosterPartFilenames(entries);

    const batchState: JsBatchState = {
      provider: "hoster",
      hosterDownload: download,
      downloadId,
      savePath: download.downloadPath,
      entries,
      sourceUri: download.uri,
      rootFolderName,
      currentIndex: 0,
      activeIndex: -1,
      completedBytes: 0,
      totalBytes: 0,
      lastSpeedUpdate: Date.now(),
      bytesAtLastSpeedUpdate: null,
      batchSpeed: 0,
    };
    this.restoreHosterPartsProgress(download, batchState);
    return batchState;
  }

  protected static skipCompletedTorBoxEntries(batchState: JsBatchState) {
    // Completed earlier files need no new expiring TorBox link on resume.
    while (batchState.currentIndex < batchState.entries.length - 1) {
      const entry = batchState.entries[batchState.currentIndex];
      this.assertSafeBatchPath(batchState.savePath, entry.filename);
      const filePath = path.join(batchState.savePath, entry.filename);
      try {
        const stat = fs.statSync(filePath);
        const ranges = readRangeState(filePath);
        if (
          !stat.isFile() ||
          stat.size !== entry.size ||
          (ranges && savedRangeBytes(ranges) !== ranges.total)
        )
          break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") break;
        throw error;
      }
      batchState.completedBytes += entry.size ?? 0;
      batchState.currentIndex += 1;
    }
  }

  protected static async prepareTorBoxBatch(
    download: Download,
    downloadId: string
  ) {
    const { manifest, selected } = await this.prepareTorBoxFiles(download);
    const batchState: JsBatchState = {
      provider: "torBox",
      sourceUri: download.uri,
      downloadId,
      savePath: download.downloadPath,
      entries: selected.map((file) => ({
        fileId: file.id,
        filename: file.path,
        size: file.size,
        isZip: manifest.archiveOnly === true,
      })),
      torrentId: manifest.torrentId,
      rootFolderName:
        selected.length === 1 && !selected[0].path.includes("/")
          ? undefined
          : manifest.name,
      currentIndex: 0,
      activeIndex: -1,
      completedBytes: 0,
      totalBytes: selected.reduce((sum, file) => sum + file.size, 0),
      lastSpeedUpdate: Date.now(),
      bytesAtLastSpeedUpdate: null,
      batchSpeed: 0,
    };

    if (manifest.archiveOnly) this.skipCompletedTorBoxEntries(batchState);
    return batchState;
  }

  protected static async prepareAllDebridBatch(
    download: Download,
    downloadId: string
  ) {
    const entries = await AllDebridClient.getDownloadEntries(download.uri);
    if (!entries?.length) {
      throw new Error(DownloadError.NotCachedOnAllDebrid);
    }

    const batchState: JsBatchState = {
      provider: "allDebrid",
      sourceUri: download.uri,
      downloadId,
      savePath: download.downloadPath,
      entries: entries.map((entry) => ({
        ...entry,
        filename: this.sanitizeRelativePath(entry.filename),
      })),
      currentIndex: 0,
      activeIndex: -1,
      completedBytes: 0,
      totalBytes: entries.every((item) => typeof item.size === "number")
        ? entries.reduce((acc, item) => acc + (item.size ?? 0), 0)
        : 0,
      lastSpeedUpdate: Date.now(),
      bytesAtLastSpeedUpdate: null,
      batchSpeed: 0,
    };
    return batchState;
  }

  protected static async resolvePreparedRealDebridEntries(
    download: Download,
    downloadId: string,
    myGeneration: number,
    signal: AbortSignal
  ) {
    const prepared = this.preparedRealDebridDownloads.get(downloadId);
    this.preparedRealDebridDownloads.delete(downloadId);
    const resolved =
      prepared?.uri === download.uri &&
      prepared.selection === JSON.stringify(download.fileIndices) &&
      prepared.resolved.torrentId === download.realDebridTorrentId &&
      Date.now() - prepared.resolvedAt < this.PREPARED_JS_DOWNLOAD_TTL_MS
        ? prepared.resolved
        : await RealDebridClient.getDownloadEntriesWithTorrent(
            download.uri,
            download.fileIndices,
            download.realDebridTorrentId,
            signal
          );
    signal.throwIfAborted();
    if (
      resolved.torrentId &&
      resolved.torrentId !== download.realDebridTorrentId &&
      this.downloadingGameId === downloadId &&
      this.startGeneration === myGeneration
    ) {
      download.realDebridTorrentId = resolved.torrentId;
      await downloadsSublevel.put(downloadId, download);
    }
    return resolved.entries;
  }

  protected static restoreRealDebridBatchProgress(
    download: Download,
    batchState: JsBatchState
  ) {
    download.files = this.readLocalFileProgress(
      batchState.savePath,
      batchState.entries.map((entry) => ({
        index: entry.fileIndex!,
        path: entry.filename,
        size: entry.size,
      }))
    ).map((file, index) => {
      if (!file.completed) return file;
      const identity = getResourceIdentityState(
        path.join(batchState.savePath, file.path),
        this.getBatchResourceId(batchState, batchState.entries[index])
      );
      if (identity === "changed") {
        throw new Error(
          "The completed download file changed. Keeping the saved file."
        );
      }
      // Without a matching completion receipt, the downloader must verify saved bytes.
      return { ...file, completed: identity === "complete" };
    });
    while (batchState.currentIndex < batchState.entries.length - 1) {
      const file = download.files[batchState.currentIndex];
      if (!file.completed) break;
      batchState.completedBytes += file.size;
      batchState.currentIndex++;
    }
  }
}
