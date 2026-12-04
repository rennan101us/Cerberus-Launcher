import { getEpicDownloadService } from "../../../epic/download";
import { epicManagedErrorCode } from "../../../epic/legendary-managed-runtime";
import { Downloader } from "@shared";
import { WindowManager } from "../../../window-manager";
import type { Download } from "@types";
import { TorrentService } from "../../../torrent-service";
import { logger } from "../../../logger";
import { downloadsSublevel, levelKeys } from "@main/level";
import { SELECTIVE_TORRENT_START_TIMEOUT_MS, TORRENT_START_TIMEOUT_MS } from "../download-manager-types";
import { DownloadManagerLayer12 } from "./dm-layer-12";

export class DownloadManagerLayer13 extends DownloadManagerLayer12 {
  protected static async startTorrentDownload(
    download: Download,
    downloadId: string,
    myGeneration: number
  ) {
    logger.log("[DownloadManager] Using native libtorrent downloader");
    const payload = await this.getDownloadPayload(download);
    const isSelectiveTorrentStart =
      download.downloader === Downloader.Torrent &&
      Array.isArray(download.fileIndices) &&
      download.fileIndices.length > 0;

    const previousDownloadingGameId = this.downloadingGameId;
    const previousIsPreparingDownload = this.isPreparingDownload;
    const previousUsingJsDownloader = this.usingJsDownloader;
    const previousAllDebridBatch = this.jsBatch;

    this.downloadingGameId = downloadId;
    this.isPreparingDownload = true;
    this.usingJsDownloader = false;
    this.jsBatch = null;

    if (payload?.url) {
      this.logResolvedUrl(payload.url);
    }

    try {
      await TorrentService.call("action", payload, {
        timeout: isSelectiveTorrentStart
          ? SELECTIVE_TORRENT_START_TIMEOUT_MS
          : TORRENT_START_TIMEOUT_MS,
      });

      const downloadWasCancelledOrReplaced =
        this.downloadingGameId !== downloadId ||
        this.startGeneration !== myGeneration;

      if (downloadWasCancelledOrReplaced) {
        await this.cancelStaleTorrent(downloadId);
        return;
      }

      this.isPreparingDownload = false;
    } catch (error) {
      if (
        this.downloadingGameId === downloadId &&
        this.startGeneration === myGeneration
      ) {
        this.downloadingGameId = previousDownloadingGameId;
        this.isPreparingDownload = previousIsPreparingDownload;
        this.usingJsDownloader = previousUsingJsDownloader;
        this.jsBatch = previousAllDebridBatch;
      }

      throw error;
    }
  }

  static async startDownload(download: Download, externalSignal?: AbortSignal) {
    externalSignal?.throwIfAborted();
    if (download.downloader === Downloader.Gog) {
      const { GogDownloadService } = await import("../../../stores/gog-download-service");
      await GogDownloadService.resumeDownload(download, externalSignal);
      return;
    }
    const isHttp = this.isHttpDownloader(download.downloader);
    const downloadId = levelKeys.game(download.shop, download.objectId);

    this.queueHeldForDiskSpace = false;

    // The generation token lets a concurrent cancel/restart for the same id
    // invalidate this in-flight preparation before it spawns a downloader.
    const myGeneration = ++this.startGeneration;
    this.preparationController?.abort();
    this.preparationController = new AbortController();
    const signal = externalSignal
      ? AbortSignal.any([externalSignal, this.preparationController.signal])
      : this.preparationController.signal;

    if (download.downloader === Downloader.Epic) {
      this.downloadingGameId = downloadId;
      this.isPreparingDownload = true;
      this.usingEpicDownloader = true;
      this.usingJsDownloader = false;
      this.jsDownloader = null;
      this.jsBatch = null;
      try {
        await getEpicDownloadService().startRuntime(
          download,
          (error) => {
            if (
              this.startGeneration !== myGeneration ||
              this.downloadingGameId !== downloadId
            )
              return;
            void this.handleRuntimeDownloadError(
              downloadId,
              error,
              myGeneration
            ).catch((failure) =>
              logger.error(
                "[DownloadManager] Failed to handle Epic download error",
                failure
              )
            );
          },
          () =>
            this.startGeneration === myGeneration &&
            this.downloadingGameId === downloadId
        );
        if (
          this.startGeneration === myGeneration &&
          this.downloadingGameId === downloadId
        )
          this.isPreparingDownload = false;
      } catch (error) {
        if (this.startGeneration === myGeneration) {
          // A startup/preflight failure has no progress callback to repair its
          // persisted active record. Confirm cleanup before releasing the slot.
          await getEpicDownloadService().stop(downloadId);
          const current = await downloadsSublevel.get(downloadId);
          if (this.startGeneration !== myGeneration) throw error;
          if (
            current?.downloader === Downloader.Epic &&
            current.timestamp === download.timestamp &&
            current.epic
          ) {
            await downloadsSublevel.put(downloadId, {
              ...current,
              status: "paused",
              queued: false,
              pinnedToHero: false,
              epic: { ...current.epic, error: epicManagedErrorCode(error) },
            });
            WindowManager.sendDownloadsUpdated();
          }
          if (this.startGeneration !== myGeneration) throw error;
          this.downloadingGameId = null;
          this.isPreparingDownload = false;
          this.usingEpicDownloader = false;
        }
        throw error;
      }
      return;
    }
    this.usingEpicDownloader = false;

    if (isHttp) {
      await this.startHttpDownload(download, downloadId, myGeneration, signal);
    } else {
      await this.startTorrentDownload(download, downloadId, myGeneration);
    }
  }

  public static async initializeTorrentService(
    download?: Download,
    downloadsToSeed?: Download[]
  ) {
    await TorrentService.initialize();

    await this.applyNetworkInterface();

    if (downloadsToSeed?.length) {
      for (const seedDownload of downloadsToSeed) {
        await this.resumeSeeding(seedDownload).catch((error) => {
          logger.error("[DownloadManager] Failed to resume seeding", error);
        });
      }
    }

    if (download) {
      await this.startDownload(download).catch((error) => {
        logger.error("[DownloadManager] Failed to resume download", error);
      });
    }

    await this.applyDownloadSpeedLimit();
  }
}
