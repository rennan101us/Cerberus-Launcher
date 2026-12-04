import { getRangeDownloadedBytes, getResourceIdentityState } from "../../range-download-state";
import { Downloader, DownloadError } from "@shared";
import type { Download, DownloadFile } from "@types";
import { MailRuApi } from "../../../hosters";
import { getContentDispositionFilename } from "../../download-filename";
import path from "node:path";
import fs from "node:fs";
import { estimateMultipartTotalBytes } from "../../download-parts";
import { type JsBatchEntry, type JsBatchState, type JsDownloadOptions } from "../download-manager-types";
import { DownloadManagerLayer4 } from "./dm-layer-4";

export class DownloadManagerLayer5 extends DownloadManagerLayer4 {
  protected static async getDirectHttpDownloadOptions(
    download: Download,
    resumingFilename?: string
  ): Promise<JsDownloadOptions> {
    const browserHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    };

    if (MailRuApi.isMailRuPublicUrl(download.uri)) {
      const resolved = await MailRuApi.resolveDownload(download.uri);
      const filename =
        resumingFilename ||
        (resolved.fileName
          ? this.sanitizeFilename(resolved.fileName)
          : undefined) ||
        this.resolveFilename(
          resumingFilename,
          download.uri,
          resolved.directUrl
        );
      return {
        ...this.buildDownloadOptions(
          resolved.directUrl,
          download.downloadPath,
          filename,
          {
            ...browserHeaders,
            Referer: "https://cloud.mail.ru/",
          }
        ),
        totalSize: resolved.fileSize,
        refreshUrl: async () =>
          (await MailRuApi.resolveDownload(download.uri, { bypassCache: true }))
            .directUrl,
      };
    }

    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      download.uri
    );
    return this.buildDownloadOptions(
      download.uri,
      download.downloadPath,
      filename,
      browserHeaders
    );
  }

  protected static async getJsDownloadOptions(
    download: Download
  ): Promise<JsDownloadOptions | null> {
    const resumingFilename = download.folderName || undefined;

    switch (download.downloader) {
      case Downloader.Gofile:
        return this.getGofileDownloadOptions(download, resumingFilename);
      case Downloader.PixelDrain:
        return this.getPixelDrainDownloadOptions(download, resumingFilename);
      case Downloader.Datanodes:
        return this.getDatanodesDownloadOptions(download, resumingFilename);
      case Downloader.FuckingFast:
        return this.getFuckingFastDownloadOptions(download, resumingFilename);
      case Downloader.Mediafire:
        return this.getMediafireDownloadOptions(download, resumingFilename);
      case Downloader.RealDebrid:
        return this.getRealDebridDownloadOptions(download, resumingFilename);
      case Downloader.Premiumize:
        return this.getPremiumizeDownloadOptions(download, resumingFilename);
      case Downloader.AllDebrid:
        return this.getAllDebridDownloadOptions(download, resumingFilename);
      case Downloader.TorBox:
        return this.getTorBoxDownloadOptions(download);
      case Downloader.Hydra:
        throw new Error(DownloadError.NotCachedOnHydra);
      case Downloader.VikingFile:
        return this.getVikingFileDownloadOptions(download, resumingFilename);
      case Downloader.Rootz:
        return this.getRootzDownloadOptions(download, resumingFilename);
      case Downloader.FileKeeper:
        return this.getFileKeeperDownloadOptions(download, resumingFilename);
      case Downloader.ArchiveOrg:
        return this.getArchiveOrgDownloadOptions(download, resumingFilename);
      case Downloader.DirectHttp:
        return this.getDirectHttpDownloadOptions(download, resumingFilename);
      default:
        return null;
    }
  }

  protected static async resolvePartFilename(
    options: JsDownloadOptions
  ): Promise<string | undefined> {
    if (options.filename) return options.filename;
    const response = await fetch(options.url, {
      headers: { ...options.headers, Range: "bytes=0-0" },
      signal: AbortSignal.timeout(this.HOSTER_FILENAME_PROBE_TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (!response.ok) return undefined;
    return getContentDispositionFilename(
      response.headers.get("content-disposition")
    );
  }

  protected static assertUniqueHosterPartFilenames(entries: JsBatchEntry[]) {
    const filenames = entries
      .map((entry) => entry.filename.toLowerCase())
      .filter(Boolean);
    if (new Set(filenames).size !== filenames.length) {
      throw new Error("Two download parts have the same file name.");
    }
  }

  protected static getBatchResourceId(
    batch: JsBatchState,
    entry: JsBatchEntry
  ): string {
    return (
      entry.resourceId ??
      `${batch.provider}:${batch.sourceUri}#${entry.fileId ?? entry.fileIndex ?? entry.sourcePath ?? entry.filename}`
    );
  }

  protected static skipCompletedHosterParts(batch: JsBatchState) {
    const files = batch.hosterDownload?.files;
    // The last part still runs, so the downloader reports the batch as complete.
    while (batch.currentIndex < batch.entries.length - 1) {
      const file = files?.[batch.currentIndex];
      if (!file?.completed) break;
      batch.completedBytes += file.size;
      batch.currentIndex++;
    }
  }

  protected static estimateHosterPartsBytes(batch: JsBatchState): number {
    return estimateMultipartTotalBytes(
      batch.entries.map((entry) => entry.size),
      batch.hosterDownload?.fileSize ?? null
    );
  }

  protected static restoreHosterPartsProgress(
    download: Download,
    batchState: JsBatchState
  ) {
    const previousSizes = new Map(
      download.files?.map((file) => [file.index, file.size])
    );
    download.files = batchState.entries.map((entry, index) => {
      const file: DownloadFile = {
        index,
        path: entry.filename,
        size: previousSizes.get(index) ?? 0,
        bytesDownloaded: 0,
        completed: false,
      };
      if (file.size > 0) entry.size = file.size;
      if (!entry.filename) return file;

      this.assertSafeBatchPath(batchState.savePath, entry.filename);
      const filePath = path.join(batchState.savePath, entry.filename);
      if (!fs.existsSync(filePath)) return file;

      file.bytesDownloaded = getRangeDownloadedBytes(filePath);
      const identity = getResourceIdentityState(
        filePath,
        this.getBatchResourceId(batchState, entry)
      );
      if (identity === "changed") {
        throw new Error(
          "The completed download file changed. Keeping the saved file."
        );
      }
      if (identity === "complete") {
        file.size = file.bytesDownloaded;
        file.completed = true;
        entry.size = file.size;
      }
      return file;
    });
    this.skipCompletedHosterParts(batchState);
    batchState.totalBytes = this.estimateHosterPartsBytes(batchState);
  }
}
