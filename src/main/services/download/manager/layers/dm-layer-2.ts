import { withDownloadActivation } from "../../download-activation";
import { WindowManager } from "../../../window-manager";
import type { Download, UserPreferences } from "@types";
import { TorrentService } from "../../../torrent-service";
import { isQueueVerifyCandidate } from "../../types";
import path from "node:path";
import os from "node:os";
import { logger } from "../../../logger";
import { db, downloadsSublevel, levelKeys } from "@main/level";
import { getDownloadLayoutStateRecord, getNextQueuedDownloadFromLayout } from "../../../download-layout-state";
import { getDownloadDiskSpace } from "../../disk-space";
import { QUEUE_VERIFY_MAX_ENTRIES, QUEUE_VERIFY_TTL_MS, getQueueVerifySig, isVerifyAttemptFresh, recordVerifyAttempt } from "../../download-queue-verify";
import { DownloadManagerLayer1 } from "./dm-layer-1";

export class DownloadManagerLayer2 extends DownloadManagerLayer1 {
  protected static async getPersistedDownloadSpeedLimit() {
    const userPreferences = await db.get<string, UserPreferences | null>(
      levelKeys.userPreferences,
      { valueEncoding: "json" }
    );

    return this.normalizeDownloadSpeedLimit(
      userPreferences?.maxDownloadSpeedBytesPerSecond
    );
  }

  public static async applyDownloadSpeedLimit(
    value?: number | null
  ): Promise<void> {
    const normalizedLimit =
      value === undefined
        ? await this.getPersistedDownloadSpeedLimit()
        : this.normalizeDownloadSpeedLimit(value);

    this.maxDownloadSpeedBytesPerSecond = normalizedLimit;
    this.jsDownloader?.setMaxDownloadSpeedBytesPerSecond(normalizedLimit);

    await TorrentService.call("action", {
      action: "set_download_limit",
      max_download_speed_bytes_per_second: normalizedLimit,
    }).catch((error) => {
      logger.error(
        "[DownloadManager] Failed to update torrent download speed limit:",
        error
      );
    });
  }

  protected static async getPersistedNetworkInterface() {
    const userPreferences = await db.get<string, UserPreferences | null>(
      levelKeys.userPreferences,
      { valueEncoding: "json" }
    );

    return userPreferences?.torrentNetworkInterface ?? null;
  }

  protected static resolveNetworkInterfaceBinding(name: string | null): string {
    if (!name) return "";

    const addresses = os.networkInterfaces()[name] ?? [];
    const usable = addresses.filter(
      (address) =>
        !address.internal &&
        !(
          address.family === "IPv6" &&
          address.address.toLowerCase().startsWith("fe80")
        )
    );

    if (usable.length === 0) return name;

    return usable.map((address) => address.address).join(",");
  }

  public static async applyNetworkInterface(
    value?: string | null
  ): Promise<void> {
    const networkInterface =
      value ?? (await this.getPersistedNetworkInterface());

    await TorrentService.call("action", {
      action: "set_network_interface",
      interface: this.resolveNetworkInterfaceBinding(networkInterface),
    }).catch((error) => {
      logger.error(
        "[DownloadManager] Failed to update torrent network interface:",
        error
      );
    });
  }

  static async resumeSeeding(download: Download) {
    await TorrentService.call("action", {
      action: "resume_seeding",
      game_id: levelKeys.game(download.shop, download.objectId),
      url: download.uri,
      save_path: download.downloadPath,
      trackers: download.customTrackers,
    });
  }

  protected static getErrorMessage(error: unknown) {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;

    try {
      return JSON.stringify(error) ?? "Unknown error";
    } catch {
      return "Unknown error";
    }
  }

  protected static async shouldBypassQueueHoldForVerify(
    download: Download
  ): Promise<boolean> {
    if (!isQueueVerifyCandidate(download)) return false;
    const key = levelKeys.game(download.shop, download.objectId);
    const sig = await getQueueVerifySig(
      path.join(download.downloadPath, download.folderName)
    );
    if (!sig) return false;
    const now = Date.now();
    const prev = this.queueVerifyAttempts.get(key);
    if (isVerifyAttemptFresh(prev, sig, now, QUEUE_VERIFY_TTL_MS)) return false;
    recordVerifyAttempt(
      this.queueVerifyAttempts,
      key,
      sig,
      now,
      QUEUE_VERIFY_MAX_ENTRIES
    );
    return true;
  }

  protected static async shouldHoldQueuedDownload(nextItemOnQueue: Download) {
    const diskSpace = await getDownloadDiskSpace(nextItemOnQueue);

    if (diskSpace && !diskSpace.hasEnoughSpace) {
      if (await this.shouldBypassQueueHoldForVerify(nextItemOnQueue)) {
        logger.log(
          `[DownloadManager] Allowing queued ${nextItemOnQueue.shop}:${nextItemOnQueue.objectId} to verify existing files before disk check`
        );
      } else {
        if (!this.queueHeldForDiskSpace) {
          logger.warn(
            `[DownloadManager] Keeping the queue on hold: ${nextItemOnQueue.downloadPath} has ${diskSpace.freeBytes} bytes free, ${diskSpace.requiredBytes} needed`
          );
          WindowManager.sendDownloadsUpdated();
        }

        this.queueHeldForDiskSpace = true;
        return true;
      }
    }
    return false;
  }

  static async resumeDownload(download: Download, signal?: AbortSignal) {
    return this.startDownload(download, signal);
  }

  protected static async activateNextQueueItem(): Promise<
    { downloadId: string; error: unknown; generation: number } | undefined
  > {
    // Seeding torrents may yield the slot; live HTTP and managed transfers may not.
    if (
      this.downloadingGameId &&
      (this.usingJsDownloader ||
        this.usingEpicDownloader ||
        this.isPreparingDownload)
    )
      return;
    const generation = this.startGeneration;
    const previousDownloadId = this.downloadingGameId;
    const isCurrent = () =>
      this.startGeneration === generation &&
      this.downloadingGameId === previousDownloadId;
    const downloads = await downloadsSublevel.values().all();
    if (downloads.some((download) => download.status === "active"))
      return undefined;
    const layoutState = await getDownloadLayoutStateRecord();
    if (!isCurrent()) return;
    const nextItemOnQueue = getNextQueuedDownloadFromLayout(
      downloads,
      layoutState
    );

    if (nextItemOnQueue) {
      if (await this.shouldHoldQueuedDownload(nextItemOnQueue))
        return undefined;

      this.queueHeldForDiskSpace = false;

      if (!isCurrent()) return;

      const nextDownloadId = levelKeys.game(
        nextItemOnQueue.shop,
        nextItemOnQueue.objectId
      );
      const activeDownload: Download = {
        ...nextItemOnQueue,
        status: "active",
        queued: false,
        pinnedToHero: false,
        extracting: false,
        extractionProgress: 0,
      };

      await downloadsSublevel.put(nextDownloadId, activeDownload);
      WindowManager.sendDownloadsUpdated();

      try {
        await this.resumeDownload(activeDownload);
      } catch (error) {
        return {
          downloadId: nextDownloadId,
          error,
          generation: this.startGeneration,
        };
      }
    } else {
      if (!isCurrent()) return;
      this.queueHeldForDiskSpace = false;
      this.downloadingGameId = null;
      this.usingJsDownloader = false;
      this.usingEpicDownloader = false;
      this.jsDownloader = null;
      this.jsBatch = null;
    }
    return undefined;
  }

  protected static async processNextQueuedDownload() {
    const failure = await withDownloadActivation(() =>
      this.activateNextQueueItem()
    );
    if (failure)
      await this.handleRuntimeDownloadError(
        failure.downloadId,
        failure.error,
        failure.generation
      );
  }
}
