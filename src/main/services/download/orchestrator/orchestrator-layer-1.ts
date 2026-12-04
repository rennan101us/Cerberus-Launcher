import { downloadsSublevel, levelKeys } from "@main/level";
import { DownloadManager } from "../download-manager";
import { isDebridPendingError } from "../debrid-files";
import { WindowManager } from "../../window-manager";
import { Downloader } from "@shared";
import { GogDownloadService } from "../../stores/gog-download-service";
import { getDownloadId, type Download, type GameShop } from "../../../../types";
import { getNormalizedDownloadLayoutState, setDownloadLayoutQueues } from "../../download-layout-state";
import { getGameKey, asQueuedDownload, asPausedDownload, withInsertedId, DEBRID_PREPARATION_WINDOW_MS } from "./orchestrator-shared";

export class DownloadOrchestratorLayer1 {
  protected static epicActivationTail: Promise<unknown> = Promise.resolve();

  protected static acceptedEpicActivations = new Map<string, object>();

  protected static readonly backgroundStartVersions = new Map<string, number>();

  protected static readonly pendingBackgroundStarts = new Map<string, symbol>();

  protected static isShuttingDown = false;

  protected static readonly preparationControllers = new Map<
    string,
    AbortController
  >();

  protected static readonly lastDebridPollAt = new Map<string, number>();

  protected static isOnline = true;

  protected static reconnectGraceTimer: NodeJS.Timeout | null = null;

  protected static lastReconnectAt = 0;

  static preparesRealDebridInBackground(download: Download): boolean {
    return (
      download.downloader === Downloader.RealDebrid &&
      download.uri.startsWith("magnet:")
    );
  }

  static async validateDownloadOrMarkPending(
    download: Download
  ): Promise<void> {
    try {
      await DownloadManager.validateDownloadUrl(download);
    } catch (error) {
      if (!isDebridPendingError(error, download.downloader)) throw error;
      download.awaitingDebrid = true;
    }
  }

  protected static invalidateBackgroundStart(downloadKey: string) {
    this.pendingBackgroundStarts.delete(downloadKey);
    this.preparationControllers.get(downloadKey)?.abort();
    this.preparationControllers.delete(downloadKey);
    this.backgroundStartVersions.set(
      downloadKey,
      (this.backgroundStartVersions.get(downloadKey) ?? 0) + 1
    );
  }

  protected static beginPreparation(downloadKey: string) {
    if (this.isShuttingDown) {
      const error = new Error("Downloads are stopping for shutdown");
      error.name = "AbortError";
      throw error;
    }
    this.invalidateBackgroundStart(downloadKey);
    const version = this.backgroundStartVersions.get(downloadKey);
    const controller = new AbortController();
    this.preparationControllers.set(downloadKey, controller);
    return {
      signal: controller.signal,
      controller,
      isCurrent: () =>
        !controller.signal.aborted &&
        this.backgroundStartVersions.get(downloadKey) === version,
      hasCurrentVersion: () =>
        this.backgroundStartVersions.get(downloadKey) === version,
      dispose: () => {
        if (this.preparationControllers.get(downloadKey) === controller) {
          this.preparationControllers.delete(downloadKey);
        }
      },
    };
  }

  protected static clearReconnectGrace() {
    if (this.reconnectGraceTimer) {
      clearTimeout(this.reconnectGraceTimer);
      this.reconnectGraceTimer = null;
    }
  }

  static cancelPendingDebridPreparations() {
    this.isShuttingDown = true;
    this.pendingBackgroundStarts.clear();
    for (const key of this.preparationControllers.keys()) {
      this.invalidateBackgroundStart(key);
    }
    this.clearReconnectGrace();
  }

  protected static async getDownload(shop: GameShop, objectId: string) {
    return downloadsSublevel
      .get(levelKeys.game(shop, objectId))
      .catch(() => null);
  }

  protected static async setDownloadPausedState(
    download: Download,
    options: {
      queued?: boolean;
      status?: "paused" | "error";
    } = {}
  ) {
    if (download.downloader === Downloader.Gog) {
      return GogDownloadService.pauseDownload(download, options.queued, options.status);
    }
    const nextDownload = options.queued
      ? asQueuedDownload(download)
      : asPausedDownload(download, options.status);

    await downloadsSublevel.put(getGameKey(download), nextDownload);

    return nextDownload;
  }

  protected static async getAllDownloads() {
    return downloadsSublevel.values().all();
  }

  protected static async queueDownload(
    download: Download,
    options: {
      toFront?: boolean;
      targetIndex?: number;
    } = {}
  ) {
    const nextDownload = await this.setDownloadPausedState(
      {
        ...download,
        debridQueueOnly: undefined,
        debridQueuePosition: undefined,
      },
      { queued: true }
    );
    const downloads = await this.getAllDownloads();
    const layoutState = await getNormalizedDownloadLayoutState(downloads);
    const nextQueueOrder = withInsertedId(
      layoutState.queueOrder,
      getDownloadId(download),
      options.toFront
        ? 0
        : (options.targetIndex ?? download.debridQueuePosition)
    );

    await setDownloadLayoutQueues(
      downloads,
      nextQueueOrder,
      layoutState.pausedOrder.filter((id) => id !== getDownloadId(download))
    );

    DownloadManager.clearQueueVerifyAttempt(download);

    return nextDownload;
  }

  protected static hasActiveTransfer(downloads: Download[]) {
    // Extraction runs independently and does not reserve the transfer slot.
    return (
      DownloadManager.hasActiveDownload() ||
      downloads.some((download) => download.status === "active")
    );
  }

  static async saveAwaitingDebridDownload(
    download: Download,
    isCurrent: () => boolean = () => true
  ) {
    if (!isCurrent()) return null;
    const nextDownload = await this.setDownloadPausedState(
      {
        ...download,
        awaitingDebrid: true,
        debridAutoResume: true,
        debridPreparationDeadline:
          download.debridAutoResume === true &&
          Number.isFinite(download.debridPreparationDeadline)
            ? download.debridPreparationDeadline
            : Date.now() + DEBRID_PREPARATION_WINDOW_MS,
      },
      { queued: false }
    );
    if (!isCurrent()) return null;
    const downloads = await this.getAllDownloads();
    const layoutState = await getNormalizedDownloadLayoutState(downloads);
    await setDownloadLayoutQueues(
      downloads,
      layoutState.queueOrder.filter((id) => id !== getDownloadId(download)),
      withInsertedId(layoutState.pausedOrder, getDownloadId(download), 0)
    );
    WindowManager.sendDownloadsUpdated();

    return nextDownload;
  }
}
