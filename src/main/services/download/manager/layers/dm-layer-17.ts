import { WindowManager } from "../../../window-manager";
import type { Download } from "@types";
import { TorrentService } from "../../../torrent-service";
import { LibtorrentPayload } from "../../types";
import { getDirSize } from "../../helpers";
import { RealDebridClient } from "../../real-debrid";
import path from "node:path";
import { logger } from "../../../logger";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { shouldFinalizeDownload } from "../../download-completion";
import { clearVerifyAttempt } from "../../download-queue-verify";
import { DownloadManagerLayer16 } from "./dm-layer-16";

export class DownloadManagerLayer17 extends DownloadManagerLayer16 {
  public static async watchDownloads() {
    const activeDownloadKey = this.downloadingGameId;
    const generation = this.startGeneration;

    if (activeDownloadKey) {
      const activeDownload = await downloadsSublevel.get(activeDownloadKey);

      if (!activeDownload) {
        await this.cancelOrphanedDownload(activeDownloadKey);
        return;
      }
    }

    this.orphanedDownloadCandidate = null;

    if (this.queueHeldForDiskSpace) {
      await this.retryQueueHeldForDiskSpace();
    }

    const status = await this.getDownloadStatus();
    if (!status || generation !== this.startGeneration) return;

    const { gameId, progress } = status;
    const [download, game] = await Promise.all([
      downloadsSublevel.get(gameId),
      gamesSublevel.get(gameId),
    ]);

    if (!download || !game || generation !== this.startGeneration) return;

    if (!status.isCheckingFiles && !status.isDownloadingMetadata) {
      const live = status.download
        ? {
            bytesDownloaded: status.download.bytesDownloaded,
            fileSize: status.download.fileSize,
          }
        : undefined;

      if (await this.haltDownloadIfStorageIsFull(download, game, gameId, live))
        return;
    }

    if (generation !== this.startGeneration) return;

    this.sendProgressUpdate(progress, status, game);

    if (
      shouldFinalizeDownload({
        usingJsDownloader: this.usingJsDownloader,
        usingEpicDownloader: this.usingEpicDownloader,
        isCheckingFiles: status.isCheckingFiles,
        isDownloadingMetadata: status.isDownloadingMetadata,
        progress,
        downloadStatus: download.status,
      })
    ) {
      await this.handleDownloadCompletion(download, game, gameId);
    }
  }

  public static clearQueueVerifyAttempt(
    download: Pick<Download, "shop" | "objectId">
  ): void {
    clearVerifyAttempt(
      this.queueVerifyAttempts,
      levelKeys.game(download.shop, download.objectId)
    );
  }

  static async pauseSeeding(downloadKey: string) {
    await TorrentService.call("action", {
      action: "pause_seeding",
      game_id: downloadKey,
    });
  }

  public static async getSeedStatus() {
    let seedStatus: LibtorrentPayload[] = [];

    try {
      seedStatus = await TorrentService.call<LibtorrentPayload[] | []>(
        "seed_status"
      ).then((res) => res.data);
    } catch (error) {
      logger.error("[DownloadManager] Torrent seed status poll failed", error);
      WindowManager.sendToAppWindows("on-seeding-status", []);
      return;
    }

    if (!seedStatus.length) {
      WindowManager.sendToAppWindows("on-seeding-status", []);
      return;
    }

    logger.log(seedStatus);

    for (const status of seedStatus) {
      const download = await downloadsSublevel.get(status.gameId);

      if (!download) continue;

      const totalSize = await getDirSize(
        path.join(download.downloadPath, status.folderName)
      );

      if (totalSize < status.fileSize) {
        await this.pauseSeeding(status.gameId);

        await downloadsSublevel.put(status.gameId, {
          ...download,
          status: "paused",
          shouldSeed: false,
          pinnedToHero: false,
          progress:
            status.fileSize > 0
              ? Math.min(totalSize / status.fileSize, 1)
              : download.progress,
        });
        WindowManager.sendDownloadsUpdated();

        WindowManager.sendToAppWindows("on-hard-delete");
      }
    }

    WindowManager.sendToAppWindows("on-seeding-status", seedStatus);
  }

  public static requiresPauseConfirmation(downloadKey: string): boolean {
    const batch = this.jsBatch;
    const entry = batch?.entries[batch.currentIndex];
    return (
      this.downloadingGameId === downloadKey &&
      batch?.provider === "torBox" &&
      entry?.isZip === true &&
      this.jsDownloader?.getDownloadStatus()?.resumeCapability === "unsupported"
    );
  }

  public static confirmPauseDownload(
    downloadKey: string,
    confirmed = false
  ): boolean {
    return confirmed || !this.requiresPauseConfirmation(downloadKey);
  }

  public static async prepareRealDebridDownload(
    download: Download,
    signal?: AbortSignal
  ): Promise<boolean> {
    const downloadId = levelKeys.game(download.shop, download.objectId);
    const resolved = await RealDebridClient.getDownloadEntriesWithTorrent(
      download.uri,
      download.fileIndices,
      download.realDebridTorrentId,
      signal
    );
    signal?.throwIfAborted();
    download.realDebridTorrentId =
      resolved.torrentId ?? download.realDebridTorrentId;
    if (!resolved.entries?.length) return false;
    this.preparedRealDebridDownloads.set(downloadId, {
      uri: download.uri,
      selection: JSON.stringify(download.fileIndices),
      resolvedAt: Date.now(),
      resolved,
    });
    return true;
  }
}
