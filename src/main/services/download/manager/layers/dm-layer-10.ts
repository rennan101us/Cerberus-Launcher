import { WindowManager } from "../../../window-manager";
import type { Download } from "@types";
import { logger } from "../../../logger";
import { downloadsSublevel } from "@main/level";
import { TorBoxClient } from "../../torbox";
import { TorBoxBatchDownloader } from "../../torbox-batch-downloader";
import { JsHttpDownloader, type JsHttpDownloaderStatus } from "../../js-http-downloader";
import { MIN_BATCH_COMPLETION_RATIO, type JsBatchEntry, type JsBatchState } from "../download-manager-types";
import { DownloadManagerLayer9 } from "./dm-layer-9";

export class DownloadManagerLayer10 extends DownloadManagerLayer9 {
  protected static async persistPausedJsProgress(
    downloadKey: string,
    isCurrent: () => boolean
  ) {
    const status = await this.getDownloadStatusFromJs();
    if (!isCurrent()) return;
    const download = await downloadsSublevel.get(downloadKey);
    if (!isCurrent()) return;
    if (status?.download && download) {
      await downloadsSublevel.put(downloadKey, {
        ...download,
        bytesDownloaded: status.download.bytesDownloaded,
        progress: status.download.progress,
        files: status.download.files,
        folderName: status.download.folderName,
        fileSize: status.download.fileSize,
      });
    }
  }

  protected static async reportRuntimeDownloadError(
    downloadId: string,
    error: unknown,
    generation: number
  ) {
    try {
      await this.handleRuntimeDownloadError(downloadId, error, generation);
    } catch (error_) {
      logger.error(
        `[DownloadManager] Failed to handle download error for ${downloadId}`,
        error_
      );
    }
  }

  protected static startTorBoxFiles(
    download: Download,
    batch: JsBatchState,
    generation: number
  ): void {
    const downloader = new TorBoxBatchDownloader(
      download.files!,
      batch.rootFolderName ?? batch.entries[0]?.filename ?? "",
      (index, signal) =>
        TorBoxClient.requestLink(
          batch.torrentId!,
          batch.entries[index].fileId!,
          signal
        ),
      (index, url) => {
        const entry = batch.entries[index];
        this.assertSafeBatchPath(batch.savePath, entry.filename);
        return this.getBatchDownloadOptions(batch, entry, url);
      }
    );
    this.jsBatch = null;
    this.jsDownloader = downloader;
    downloader.setMaxDownloadSpeedBytesPerSecond(
      this.maxDownloadSpeedBytesPerSecond
    );
    this.isPreparingDownload = false;
    void downloader.startDownload().catch(async (error) => {
      if (
        this.startGeneration !== generation ||
        this.jsDownloader !== downloader
      )
        return;
      try {
        await this.persistPausedJsProgress(
          batch.downloadId,
          () =>
            this.startGeneration === generation &&
            this.jsDownloader === downloader
        );
      } catch (persistError) {
        logger.error(
          "[DownloadManager] Failed to save batch progress",
          persistError
        );
      }
      await this.reportRuntimeDownloadError(
        batch.downloadId,
        error,
        generation
      );
    });
  }

  protected static isCurrentBatch(
    batch: JsBatchState,
    downloader: JsHttpDownloader,
    generation: number
  ): boolean {
    return (
      this.jsBatch === batch &&
      this.jsDownloader === downloader &&
      this.startGeneration === generation &&
      this.downloadingGameId === batch.downloadId
    );
  }

  protected static async cleanupBatch(
    batch: JsBatchState,
    downloader: JsHttpDownloader,
    generation: number
  ): Promise<boolean> {
    // A failed request does not invalidate the bytes already saved. Only an
    // explicit cancellation or confirmed invalid output may remove them.
    if (!this.isCurrentBatch(batch, downloader, generation)) return false;
    await downloader?.waitForIdle();
    if (!this.isCurrentBatch(batch, downloader, generation)) return false;
    downloader?.cancelDownload(false);
    this.usingJsDownloader = false;
    this.jsDownloader = null;
    this.jsBatch = null;
    this.downloadingGameId = null;
    this.isPreparingDownload = false;
    WindowManager.mainWindow?.setProgressBar(-1);
    return true;
  }

  protected static async rejectMismatchedBatchEntry(
    batch: JsBatchState,
    entry: JsBatchEntry,
    downloader: JsHttpDownloader,
    status: JsHttpDownloaderStatus
  ): Promise<boolean> {
    const expectedSize = entry.size ?? 0;
    const requiresExactSize =
      batch.provider === "torBox" || batch.provider === "realDebrid";
    const sizeMismatch =
      !entry.isZip &&
      (requiresExactSize
        ? status.bytesDownloaded !== expectedSize
        : expectedSize > 0 &&
          status.bytesDownloaded < expectedSize * MIN_BATCH_COMPLETION_RATIO);
    if (!sizeMismatch) return false;

    logger.error(
      `[DownloadManager] ${batch.provider} batch entry ${batch.currentIndex} size mismatch: ` +
        `downloaded=${status.bytesDownloaded} expected=${expectedSize}. ` +
        `The download URL may have returned an error page.`
    );
    const generation = batch.generation ?? this.startGeneration;
    const mismatchDownloadId = batch.downloadId;
    if (!this.isCurrentBatch(batch, downloader, generation)) return true;
    if (!(await this.cleanupBatch(batch, downloader, generation))) return true;
    if (mismatchDownloadId) {
      await this.handleRuntimeDownloadError(
        mismatchDownloadId,
        new Error(
          "A downloaded file returned fewer bytes than expected. Its link may have expired."
        ),
        generation
      );
    }
    return true;
  }

  protected static bankCompletedBatchEntry(
    batch: JsBatchState,
    entry: JsBatchEntry,
    status: JsHttpDownloaderStatus
  ): void {
    if (batch.provider === "hoster") {
      entry.size = status.bytesDownloaded;
      batch.completedBytes += status.bytesDownloaded;
      batch.currentIndex += 1;
      batch.totalBytes = this.estimateHosterPartsBytes(batch);
      return;
    }
    const expectedSize = entry.size ?? 0;
    if (entry.isZip && expectedSize !== status.bytesDownloaded) {
      batch.totalBytes += status.bytesDownloaded - expectedSize;
      entry.size = status.bytesDownloaded;
    }
    const bankedBytes =
      entry.isZip || !entry.size || entry.size <= 0
        ? status.bytesDownloaded
        : entry.size;
    batch.completedBytes += bankedBytes;
    batch.currentIndex += 1;
  }

  protected static async failJsBatchEntry(
    batch: JsBatchState,
    downloader: JsHttpDownloader,
    generation: number,
    err: unknown
  ) {
    if (!this.isCurrentBatch(batch, downloader, generation)) return;
    logger.error(`[DownloadManager] ${batch.provider} batch entry error:`, err);
    const failedDownloadId = batch.downloadId;
    const status = await this.getDownloadStatusFromJs();
    if (!this.isCurrentBatch(batch, downloader, generation)) return;
    const download = failedDownloadId
      ? await downloadsSublevel.get(failedDownloadId)
      : null;
    if (!this.isCurrentBatch(batch, downloader, generation)) return;
    if (failedDownloadId && download && status?.download) {
      await downloadsSublevel.put(failedDownloadId, {
        ...download,
        bytesDownloaded: status.download.bytesDownloaded,
        progress: status.download.progress,
        fileSize: status.download.fileSize,
        folderName: status.download.folderName,
      });
    }
    if (!(await this.cleanupBatch(batch, downloader, generation))) return;
    if (failedDownloadId) {
      await this.handleRuntimeDownloadError(failedDownloadId, err, generation);
    }
  }
}
