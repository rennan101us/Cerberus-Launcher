import { Downloader } from "@shared";
import type { Download } from "@types";
import { logger } from "../../../logger";
import { downloadsSublevel } from "@main/level";
import { JsHttpDownloader } from "../../js-http-downloader";
import { type JsBatchEntry, type JsBatchState, type JsDownloadOptions } from "../download-manager-types";
import { DownloadManagerLayer10 } from "./dm-layer-10";

export class DownloadManagerLayer11 extends DownloadManagerLayer10 {
  protected static async runJsBatchEntry(
    batch: JsBatchState,
    downloader: JsHttpDownloader,
    entry: JsBatchEntry
  ): Promise<boolean> {
    const generation = batch.generation ?? this.startGeneration;
    try {
      if (!this.isCurrentBatch(batch, downloader, generation)) return false;
      const url =
        (batch.provider === "torBox" || batch.provider === "realDebrid") &&
        !entry.isZip &&
        entry.size === 0
          ? "about:blank"
          : await this.resolveBatchEntryUrl(batch, entry, true);
      if (!this.isCurrentBatch(batch, downloader, generation)) {
        return false;
      }
      if (!url) throw new Error("The download link is unavailable.");

      const options = this.getBatchDownloadOptions(batch, entry, url);
      this.logResolvedUrl(options.url);
      batch.activeIndex = batch.currentIndex;
      await downloader.startDownload(options);

      if (!this.isCurrentBatch(batch, downloader, generation)) {
        return false;
      }
      const status = downloader.getDownloadStatus();
      if (!status || status.status === "paused" || status.status === "error") {
        return false;
      }
      if (
        await this.rejectMismatchedBatchEntry(batch, entry, downloader, status)
      ) {
        return false;
      }
      this.bankCompletedBatchEntry(batch, entry, status);
      return true;
    } catch (err) {
      await this.failJsBatchEntry(batch, downloader, generation, err);
      return false;
    }
  }

  protected static async runJsBatch() {
    while (this.jsBatch && this.jsDownloader) {
      const batch = this.jsBatch;
      const downloader = this.jsDownloader;
      if (!(downloader instanceof JsHttpDownloader)) break;
      if (batch.provider === "hoster") this.skipCompletedHosterParts(batch);
      const entry = batch.entries[batch.currentIndex];
      if (!entry) break;
      if (!(await this.runJsBatchEntry(batch, downloader, entry))) break;
    }
  }

  protected static async startBatchDownload(
    download: Download,
    downloadId: string,
    myGeneration: number,
    signal: AbortSignal,
    preparedOptions: JsDownloadOptions | null = null
  ) {
    let batchState: JsBatchState;
    if (download.parts) {
      batchState = await this.prepareHosterPartsBatch(
        download,
        downloadId,
        preparedOptions
      );
    } else {
      switch (download.downloader) {
        case Downloader.TorBox:
          batchState = await this.prepareTorBoxBatch(download, downloadId);
          break;
        case Downloader.AllDebrid:
          batchState = await this.prepareAllDebridBatch(download, downloadId);
          break;
        default:
          batchState = await this.prepareRealDebridBatch(
            download,
            downloadId,
            myGeneration,
            signal
          );
      }
    }
    if (!this.isCurrentStart(downloadId, myGeneration, signal)) {
      logger.log(
        "[DownloadManager] Download was superseded during preparation; aborting start"
      );
      return;
    }

    if (batchState.provider === "torBox" || batchState.provider === "hoster") {
      const record = await downloadsSublevel.get(downloadId);
      if (!record || signal.aborted || this.startGeneration !== myGeneration)
        return;
      await downloadsSublevel.put(downloadId, {
        ...record,
        files: download.files,
        folderName:
          batchState.provider === "hoster"
            ? (batchState.rootFolderName ?? null)
            : record.folderName,
      });
      if (signal.aborted || this.startGeneration !== myGeneration) return;
    }
    if (
      batchState.provider === "torBox" &&
      batchState.entries.every((entry) => !entry.isZip)
    ) {
      this.startTorBoxFiles(download, batchState, myGeneration);
      return;
    }
    batchState.generation = myGeneration;
    this.jsBatch = batchState;
    this.jsDownloader = new JsHttpDownloader();
    this.jsDownloader.setMaxDownloadSpeedBytesPerSecond(
      this.maxDownloadSpeedBytesPerSecond
    );
    this.isPreparingDownload = false;
    void this.runJsBatch();
  }

  protected static async startSingleJsDownload(
    download: Download,
    downloadId: string,
    myGeneration: number,
    signal: AbortSignal,
    preparedOptions: JsDownloadOptions | null
  ) {
    this.jsBatch = null;
    const options =
      preparedOptions ?? (await this.getJsDownloadOptions(download));

    if (!options) {
      throw new Error("Failed to get download options for JS downloader");
    }

    if (!this.isCurrentStart(downloadId, myGeneration, signal)) {
      logger.log(
        "[DownloadManager] Download was superseded during preparation; aborting start"
      );
      return;
    }

    this.jsDownloader = new JsHttpDownloader();
    this.jsDownloader.setMaxDownloadSpeedBytesPerSecond(
      this.maxDownloadSpeedBytesPerSecond
    );
    this.isPreparingDownload = false;

    this.logResolvedUrl(options.url);
    this.jsDownloader
      .startDownload({ ...options, resourceId: download.uri })
      .catch((err) =>
        this.reportRuntimeDownloadError(downloadId, err, myGeneration)
      );
  }

  protected static async startHttpDownload(
    download: Download,
    downloadId: string,
    myGeneration: number,
    signal: AbortSignal
  ) {
    logger.log("[DownloadManager] Using JS HTTP downloader");
    const preparedOptions = this.takePreparedJsDownload(download, downloadId);
    this.downloadingGameId = downloadId;
    this.isPreparingDownload = true;
    this.usingJsDownloader = true;
    try {
      const isBatch =
        Boolean(download.parts) ||
        download.downloader === Downloader.AllDebrid ||
        download.downloader === Downloader.TorBox ||
        (download.downloader === Downloader.RealDebrid &&
          download.uri.startsWith("magnet:"));
      if (isBatch) {
        await this.startBatchDownload(
          download,
          downloadId,
          myGeneration,
          signal,
          preparedOptions
        );
      } else {
        await this.startSingleJsDownload(
          download,
          downloadId,
          myGeneration,
          signal,
          preparedOptions
        );
      }
      // An aborted manifest lookup can return without ever creating a downloader.
      if (this.isPreparingDownload) signal.throwIfAborted();
    } catch (error) {
      if (this.startGeneration !== myGeneration) return;
      this.isPreparingDownload = false;
      this.usingJsDownloader = false;
      this.downloadingGameId = null;
      this.jsBatch = null;
      throw error;
    }
  }
}
