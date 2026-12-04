import { getEpicDownloadService } from "../../../epic/download";
import { Downloader } from "@shared";
import { WindowManager } from "../../../window-manager";
import type { DownloadProgress } from "@types";
import { TorrentService } from "../../../torrent-service";
import { LibtorrentPayload, LibtorrentStatus, PauseDownloadPayload, isVerifyingStatus } from "../../types";
import { calculateETA } from "../../helpers";
import { logger } from "../../../logger";
import { downloadsSublevel } from "@main/level";
import { DISK_SPACE_CHECK_INTERVAL_MS } from "../../disk-space";
import { DownloadManagerLayer13 } from "./dm-layer-13";

export class DownloadManagerLayer14 extends DownloadManagerLayer13 {
  protected static async getDownloadStatusFromRpc(): Promise<DownloadProgress | null> {
    let response: { data: LibtorrentPayload | null };

    try {
      response = await TorrentService.call<LibtorrentPayload | null>("status");
    } catch (error) {
      logger.error("[DownloadManager] Torrent status poll failed", error);
      return null;
    }

    if (response.data === null || !this.downloadingGameId) return null;
    const downloadId = this.downloadingGameId;

    try {
      const {
        progress,
        numPeers,
        numSeeds,
        downloadSpeed,
        bytesDownloaded,
        fileSize,
        folderName,
        status,
      } = response.data;

      const isDownloadingMetadata =
        status === LibtorrentStatus.DownloadingMetadata;
      const isCheckingFiles = isVerifyingStatus(status);

      const download = await downloadsSublevel.get(downloadId);

      let updatedDownload = download;

      if (!isDownloadingMetadata && !isCheckingFiles) {
        if (!download) return null;

        const effectiveFileSize =
          fileSize > 0
            ? fileSize
            : (download.selectedFilesSize ?? download.fileSize ?? 0);

        updatedDownload = {
          ...download,
          bytesDownloaded,
          fileSize: effectiveFileSize,
          progress,
          folderName,
          status: "active",
        };

        await downloadsSublevel.put(downloadId, updatedDownload);
      }

      return {
        numPeers,
        numSeeds,
        downloadSpeed,
        timeRemaining: calculateETA(
          fileSize > 0
            ? fileSize
            : (download?.selectedFilesSize ?? download?.fileSize ?? 0),
          bytesDownloaded,
          downloadSpeed
        ),
        isDownloadingMetadata,
        isCheckingFiles,
        progress,
        gameId: downloadId,
        download: updatedDownload,
      } as DownloadProgress;
    } catch {
      return null;
    }
  }

  protected static async getDownloadStatus(): Promise<DownloadProgress | null> {
    if (this.usingEpicDownloader && this.downloadingGameId) {
      const id = this.downloadingGameId;
      const generation = this.startGeneration;
      const download = await downloadsSublevel.get(id);
      if (
        !download ||
        this.downloadingGameId !== id ||
        this.startGeneration !== generation
      )
        return null;
      const status = getEpicDownloadService().progress(download);
      if (!status) {
        if (!this.isPreparingDownload) return null;
        return {
          download,
          gameId: id,
          progress: download.progress,
          downloadSpeed: 0,
          timeRemaining: -1,
          numPeers: 0,
          numSeeds: 0,
          isDownloadingMetadata: true,
          isCheckingFiles: false,
        };
      }
      if (this.downloadingGameId !== id || this.startGeneration !== generation)
        return null;
      await downloadsSublevel.put(id, status.download);
      if (this.downloadingGameId !== id || this.startGeneration !== generation)
        return null;
      return status;
    }
    if (this.usingJsDownloader) {
      return this.getDownloadStatusFromJs();
    }
    return this.getDownloadStatusFromRpc();
  }

  static async cancelDownload(downloadKey = this.downloadingGameId) {
    if (downloadKey) this.preparedRealDebridDownloads.delete(downloadKey);
    const isActiveDownload = downloadKey === this.downloadingGameId;

    if (isActiveDownload) {
      // Invalidate any in-flight startDownload preparation for this slot so a
      // late-resolving prepare cannot spawn a downloader after cancellation.
      this.startGeneration += 1;
      this.preparationController?.abort();
      this.preparationController = null;
      const generation = this.startGeneration;
      const isCurrent = () =>
        this.startGeneration === generation &&
        this.downloadingGameId === downloadKey;

      if (this.usingEpicDownloader) {
        await getEpicDownloadService().stop(downloadKey ?? undefined);
        if (!isCurrent()) return;
        this.usingEpicDownloader = false;
      } else if (this.usingJsDownloader && this.jsDownloader) {
        logger.log("[DownloadManager] Cancelling JS download");
        const downloader = this.jsDownloader;
        if (downloader.getDownloadStatus()?.status !== "complete") {
          downloader.pauseDownload();
        }
        await downloader.waitForIdle();
        if (!isCurrent() || this.jsDownloader !== downloader) return;
        downloader.cancelDownload();
        this.jsDownloader = null;
        this.usingJsDownloader = false;
        this.jsBatch = null;
      } else {
        await TorrentService.call("action", {
          action: "cancel",
          game_id: downloadKey,
        }).catch((err) => logger.error("Failed to cancel game download", err));
      }

      if (!isCurrent()) return;
      WindowManager.mainWindow?.setProgressBar(-1);
      WindowManager.sendToAppWindows("on-download-progress", null);
      this.downloadingGameId = null;
      this.isPreparingDownload = false;
      this.usingJsDownloader = false;
      this.usingEpicDownloader = false;
      this.jsBatch = null;
    } else if (downloadKey) {
      const download = await downloadsSublevel.get(downloadKey);
      if (download?.downloader === Downloader.Epic) {
        await getEpicDownloadService().stop(downloadKey);
        return;
      }
      await TorrentService.call("action", {
        action: "cancel",
        game_id: downloadKey,
      }).catch((err) => logger.error("Failed to cancel game download", err));
    }
  }

  protected static async cancelOrphanedDownload(downloadKey: string) {
    if (
      this.orphanedDownloadCandidate?.downloadKey !== downloadKey ||
      this.orphanedDownloadCandidate.generation !== this.startGeneration
    ) {
      this.orphanedDownloadCandidate = {
        downloadKey,
        generation: this.startGeneration,
      };
      return;
    }

    this.orphanedDownloadCandidate = null;

    logger.warn(
      `[DownloadManager] Download entry for ${downloadKey} no longer exists, cancelling orphaned download`
    );

    await this.cancelDownload(downloadKey);
  }

  protected static async retryQueueHeldForDiskSpace() {
    const now = Date.now();

    if (now - this.lastQueueRetry < DISK_SPACE_CHECK_INTERVAL_MS) return;

    this.lastQueueRetry = now;

    await this.processNextQueuedDownload();
  }

  static async pauseDownload(downloadKey = this.downloadingGameId) {
    if (downloadKey === this.downloadingGameId) {
      this.startGeneration += 1;
      this.preparationController?.abort();
      this.preparationController = null;
    }
    const generation = this.startGeneration;
    const isCurrent = () =>
      this.startGeneration === generation &&
      this.downloadingGameId === downloadKey;
    if (isCurrent() && this.usingEpicDownloader) {
      await getEpicDownloadService().stop(downloadKey ?? undefined);
      if (!isCurrent()) return;
      this.usingEpicDownloader = false;
      this.isPreparingDownload = false;
    } else if (isCurrent() && this.usingJsDownloader && this.jsDownloader) {
      logger.log("[DownloadManager] Pausing JS download");
      const downloader = this.jsDownloader;
      downloader.pauseDownload();
      await downloader.waitForIdle();
      if (!isCurrent() || this.jsDownloader !== downloader) return;

      if (downloadKey)
        await this.persistPausedJsProgress(downloadKey, isCurrent);
    } else if (downloadKey) {
      await TorrentService.call("action", {
        action: "pause",
        game_id: downloadKey,
      } as PauseDownloadPayload).catch(() => {});
    }

    if (isCurrent()) {
      WindowManager.mainWindow?.setProgressBar(-1);
      this.downloadingGameId = null;
    }
  }
}
