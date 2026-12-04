import { announceDownloadProgress } from "../../../agent/tasks/agent-download-speech";
import { Downloader } from "@shared";
import { WindowManager } from "../../../window-manager";
import { publishDownloadHaltedNotification } from "../../../notifications";
import type { Download, DownloadProgress, Game } from "@types";
import path from "node:path";
import { logger } from "../../../logger";
import { downloadsSublevel, levelKeys } from "@main/level";
import { sanitizeExtractedDirectoryTree } from "@main/helpers/sanitize-extracted-paths";
import { getDownloadLayoutStateRecord, setDownloadLayoutQueues } from "../../../download-layout-state";
import { DISK_SPACE_CHECK_INTERVAL_MS, getDownloadDiskSpace } from "../../disk-space";
import { DownloadManagerLayer14 } from "./dm-layer-14";

export class DownloadManagerLayer15 extends DownloadManagerLayer14 {
  protected static async haltDownloadIfStorageIsFull(
    download: Download,
    game: Game,
    downloadKey: string,
    live?: { bytesDownloaded?: number | null; fileSize?: number | null }
  ) {
    if (download.progress >= 1) return false;

    const now = Date.now();

    if (
      this.lastDiskSpaceCheck?.downloadKey === downloadKey &&
      now - this.lastDiskSpaceCheck.timestamp < DISK_SPACE_CHECK_INTERVAL_MS
    ) {
      return false;
    }

    this.lastDiskSpaceCheck = { downloadKey, timestamp: now };

    const diskSpace = await getDownloadDiskSpace(download, live);

    if (!diskSpace) {
      logger.error(
        `[DownloadManager] Failed to read free space for ${download.downloadPath}`
      );
      return false;
    }

    if (diskSpace.hasEnoughSpace) return false;

    logger.warn(
      `[DownloadManager] Halting ${downloadKey}: ${download.downloadPath} has ${diskSpace.freeBytes} bytes free, ${diskSpace.requiredBytes} needed`
    );

    this.lastDiskSpaceCheck = null;

    await this.pauseDownload(downloadKey);
    WindowManager.sendToAppWindows("on-download-progress", null);

    await downloadsSublevel.put(downloadKey, {
      ...download,
      status: "error",
      queued: false,
      pinnedToHero: false,
      extracting: false,
    });

    const downloads = await downloadsSublevel.values().all();
    const layoutState = await getDownloadLayoutStateRecord();
    await setDownloadLayoutQueues(
      downloads,
      layoutState.queueOrder.filter((id) => id !== downloadKey),
      [
        downloadKey,
        ...layoutState.pausedOrder.filter((id) => id !== downloadKey),
      ]
    );

    WindowManager.sendDownloadsUpdated();
    WindowManager.sendToAppWindows("on-download-halted", game.title);

    await publishDownloadHaltedNotification(game).catch((error) => {
      logger.error(
        "[DownloadManager] Failed to publish download halted notification",
        error
      );
    });

    await this.processNextQueuedDownload();

    return true;
  }

  protected static sendProgressUpdate(
    progress: number,
    status: DownloadProgress,
    game: Game
  ) {
    if (WindowManager.mainWindow) {
      WindowManager.mainWindow.setProgressBar(progress === 1 ? -1 : progress);
    }

    WindowManager.sendToAppWindows(
      "on-download-progress",
      structuredClone({ ...status, game })
    );
    announceDownloadProgress(status, game);
  }

  protected static async updateDownloadStatus(
    download: Download,
    gameId: string,
    shouldSeed?: boolean
  ): Promise<boolean> {
    const shouldExtract = download.automaticallyExtract;
    const isSelectiveTorrent =
      download.downloader === Downloader.Torrent &&
      Array.isArray(download.fileIndices) &&
      download.fileIndices.length > 0;

    if (
      shouldSeed &&
      download.downloader === Downloader.Torrent &&
      !isSelectiveTorrent
    ) {
      await downloadsSublevel.put(gameId, {
        ...download,
        status: "seeding",
        shouldSeed: true,
        queued: false,
        pinnedToHero: false,
        extracting: shouldExtract,
      });
      WindowManager.sendDownloadsUpdated();

      return true;
    } else {
      await downloadsSublevel.put(gameId, {
        ...download,
        status: "complete",
        shouldSeed: false,
        queued: false,
        pinnedToHero: false,
        extracting: shouldExtract,
      });
      WindowManager.sendDownloadsUpdated();
      await this.cancelDownload(gameId);

      return false;
    }
  }

  protected static async sanitizeDownloadedFolder(
    download: Download,
    extractionPath: string
  ) {
    // Never rename folders still being seeded or Switch/Mac-native payloads
    if (
      download.shouldSeed ||
      download.shop === "switch1" ||
      download.shop === "switch2" ||
      download.shop === "mac_native"
    ) {
      return;
    }
    try {
      const result = await sanitizeExtractedDirectoryTree(extractionPath);
      if (result.finalRootDir !== extractionPath && download.folderName) {
        const key = levelKeys.game(download.shop, download.objectId);
        const current = await downloadsSublevel.get(key);
        if (current) {
          await downloadsSublevel.put(key, {
            ...current,
            folderName: path.basename(result.finalRootDir),
          });
        }
      }
      if (result.renamedCount > 0) {
        logger.log(
          `[DownloadManager] Sanitized ${result.renamedCount} folder name(s) for Wine compatibility`
        );
      }
    } catch (error) {
      logger.warn("[DownloadManager] Folder name sanitization failed", error);
    }
  }
}
