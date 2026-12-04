import { DownloadError } from "@shared";
import type { Download } from "@types";
import { RealDebridClient } from "../../real-debrid";
import { TorBoxClient } from "../../torbox";
import { AllDebridClient } from "../../all-debrid";
import { getDebridRootFolderName } from "../../debrid-files";
import { type JsHttpDownloaderOptions } from "../../js-http-downloader";
import { realDebridConnections, type JsBatchEntry, type JsBatchState } from "../download-manager-types";
import { DownloadManagerLayer6 } from "./dm-layer-6";

export class DownloadManagerLayer7 extends DownloadManagerLayer6 {
  protected static async prepareRealDebridBatch(
    download: Download,
    downloadId: string,
    myGeneration: number,
    signal: AbortSignal
  ) {
    const provider = "realDebrid";
    const entries = await this.resolvePreparedRealDebridEntries(
      download,
      downloadId,
      myGeneration,
      signal
    );
    if (!entries?.length) {
      throw new Error(DownloadError.NotCachedOnRealDebrid);
    }
    const batchState: JsBatchState = {
      provider,
      downloadId,
      savePath: download.downloadPath,
      entries: entries.map((entry) => ({
        url: entry.url,
        filename: this.sanitizeRelativePath(
          this.getDebridOutputPath(download, entry, entries.length)
        ),
        size: entry.size,
        isZip: entry.isArchive === true,
        resourceId: entry.resourceId,
        preparedLink: entry.preparedLink,
        isLocked: "isLocked" in entry && entry.isLocked === true,
        fileIndex: entry.index,
        sourcePath: entry.sourcePath ?? entry.path,
        chunks:
          "chunks" in entry && typeof entry.chunks === "number"
            ? entry.chunks
            : undefined,
      })),
      sourceUri: download.uri,
      rootFolderName: getDebridRootFolderName(
        entries.map((entry) => this.sanitizeRelativePath(entry.path))
      ),
      currentIndex: 0,
      activeIndex: -1,
      completedBytes: 0,
      totalBytes: entries.reduce((sum, entry) => sum + entry.size, 0),
      lastSpeedUpdate: Date.now(),
      bytesAtLastSpeedUpdate: null,
      batchSpeed: 0,
    };
    this.restoreRealDebridBatchProgress(download, batchState);

    return batchState;
  }

  protected static isCurrentStart(
    downloadId: string,
    generation: number,
    signal?: AbortSignal
  ) {
    return (
      !signal?.aborted &&
      this.downloadingGameId === downloadId &&
      this.startGeneration === generation
    );
  }

  protected static assignHosterPartFilename(
    batch: JsBatchState,
    entry: JsBatchEntry,
    resolvedFilename: string | undefined
  ) {
    if (!entry.filename) {
      if (!resolvedFilename) {
        throw new Error("A download part has no file name.");
      }
      entry.filename = `${batch.rootFolderName}/${this.sanitizeFilename(resolvedFilename)}`;
      this.assertUniqueHosterPartFilenames(batch.entries);
    }
    this.assertSafeBatchPath(batch.savePath, entry.filename);
  }

  protected static async resolveHosterPartUrl(
    batch: JsBatchState,
    entry: JsBatchEntry,
    reusePreparedLink = false
  ): Promise<string> {
    const prepared = entry.preparedLink;
    entry.preparedLink = undefined;
    const age = prepared ? Date.now() - prepared.resolvedAt : Infinity;
    if (
      !reusePreparedLink ||
      !prepared ||
      age < 0 ||
      age >= this.PREPARED_JS_DOWNLOAD_TTL_MS
    ) {
      const options = await this.getJsDownloadOptions({
        ...batch.hosterDownload!,
        uri: entry.url!,
        folderName: null,
      });
      if (!options) throw new Error("The download link is unavailable.");
      entry.headers = options.headers;
      this.assignHosterPartFilename(
        batch,
        entry,
        entry.filename ? undefined : await this.resolvePartFilename(options)
      );
      return options.url;
    }
    this.assignHosterPartFilename(batch, entry, undefined);
    return prepared.url;
  }

  protected static async resolveBatchEntryUrl(
    batch: JsBatchState,
    entry: JsBatchEntry,
    reusePreparedLink = false
  ): Promise<string | undefined> {
    if (batch.provider === "hoster") {
      return this.resolveHosterPartUrl(batch, entry, reusePreparedLink);
    }
    this.assertSafeBatchPath(batch.savePath, entry.filename);
    const url = entry.url;
    if (batch.provider === "torBox") {
      if (batch.torrentId === undefined || entry.fileId === undefined) {
        throw new Error("The TorBox file selection is incomplete.");
      }
      return TorBoxClient.requestLink(batch.torrentId, entry.fileId);
    }
    if (batch.provider === "realDebrid" && entry.isLocked && url) {
      const prepared = entry.preparedLink;
      entry.preparedLink = undefined;
      const age = prepared ? Date.now() - prepared.resolvedAt : Infinity;
      if (
        reusePreparedLink &&
        prepared?.url &&
        age >= 0 &&
        age < this.PREPARED_JS_DOWNLOAD_TTL_MS
      ) {
        return prepared.url;
      }
      const unlocked = await RealDebridClient.unlockFileWithDetails(
        url,
        entry.sourcePath ?? entry.filename,
        entry.isZip ? 0 : (entry.size ?? 0),
        this.preparationController?.signal
      );
      entry.chunks = unlocked.chunks;
      return unlocked.url;
    }
    if (batch.provider === "allDebrid" && entry.isLocked && url) {
      return AllDebridClient.unlockDownloadLink(url);
    }
    return url;
  }

  protected static getBatchUrlRefresh(
    batch: JsBatchState,
    entry: JsBatchEntry,
    options: JsHttpDownloaderOptions
  ) {
    if (batch.provider === "hoster") {
      return async () => {
        const link = await this.resolveHosterPartUrl(batch, entry);
        options.headers = entry.headers;
        return link;
      };
    }
    const { torrentId } = batch;
    const { fileId } = entry;
    if (
      batch.provider === "torBox" &&
      torrentId !== undefined &&
      fileId !== undefined
    ) {
      return () => TorBoxClient.requestLink(torrentId, fileId);
    }
    if (batch.provider !== "realDebrid" || !entry.url) return undefined;
    return async () => {
      const link = await this.resolveBatchEntryUrl(batch, entry);
      if (!link) throw new Error("The download link is unavailable.");
      options.parallelRangeConnections = realDebridConnections(entry.chunks);
      return link;
    };
  }
}
