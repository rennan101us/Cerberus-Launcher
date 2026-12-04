import { downloadsSublevel } from "@main/level";
import { DownloadManager } from "../download-manager";
import { isDebridPendingError } from "../debrid-files";
import { WindowManager } from "../../window-manager";
import { logger } from "../../logger";
import { Downloader } from "@shared";
import { getDownloadId, isActiveLikeDownload, type Download } from "../../../../types";
import { getNormalizedDownloadLayoutState, removeDownloadFromLayoutState, setDownloadLayoutQueues, syncDownloadLayoutState } from "../../download-layout-state";
import { DownloadOrchestratorLayer2 } from "./orchestrator-layer-2";
import { getGameKey, withInsertedId, NO_INTERNET_GRACE_MS, RECONNECT_DEBOUNCE_MS } from "./orchestrator-shared";

export class DownloadOrchestratorLayer3 extends DownloadOrchestratorLayer2 {
  protected static async pauseDownload(
    download: Download,
    options: {
      reason?: "paused" | "error";
      queueActiveReplacement?: boolean;
      startNextQueued?: boolean;
    } = {}
  ) {
    this.acceptedEpicActivations.delete(getDownloadId(download));
    this.invalidateBackgroundStart(getGameKey(download));
    const shouldPauseRuntime = isActiveLikeDownload(download) && download.downloader !== Downloader.Gog;

    if (shouldPauseRuntime) {
      await DownloadManager.pauseDownload(getGameKey(download));
      WindowManager.sendToAppWindows("on-download-progress", null);
    }

    const savedDownload = shouldPauseRuntime
      ? ((await this.getDownload(download.shop, download.objectId)) ?? download)
      : download;
    const nextDownload = await this.setDownloadPausedState(
      {
        ...savedDownload,
        debridAutoResume: false,
        debridQueueOnly: undefined,
        debridQueuePosition: undefined,
        debridPreparationDeadline: undefined,
      },
      {
        queued: options.queueActiveReplacement,
        status: options.reason === "error" ? "error" : "paused",
      }
    );

    if (options.queueActiveReplacement) {
      await this.queueDownload(nextDownload, { toFront: true });
    } else {
      const downloads = await this.getAllDownloads();
      const layoutState = await getNormalizedDownloadLayoutState(downloads);
      const nextPausedOrder = withInsertedId(
        layoutState.pausedOrder,
        getDownloadId(download),
        0
      );

      await setDownloadLayoutQueues(
        downloads,
        layoutState.queueOrder.filter((id) => id !== getDownloadId(download)),
        nextPausedOrder
      );
    }

    if (options.startNextQueued && !DownloadManager.hasActiveDownload()) {
      const downloads = await this.getAllDownloads();
      if (!this.hasActiveTransfer(downloads)) {
        await this.startNextQueuedDownload(
          downloads.filter(
            (entry) => getDownloadId(entry) !== getDownloadId(nextDownload)
          )
        );
      }
    }

    WindowManager.sendDownloadsUpdated();

    return nextDownload;
  }

  protected static async stopActiveDownloadForNoNetwork() {
    const downloadId = DownloadManager.getActiveDownloadId();
    if (!downloadId) return;

    const download = await downloadsSublevel.get(downloadId).catch(() => null);
    if (!download) return;

    logger.log(
      "[DownloadOrchestrator] No connection after the grace window; pausing the download"
    );
    await this.pauseDownload(download, {
      reason: "paused",
      startNextQueued: false,
    });
  }

  static onNetworkStatusChanged(payload: {
    online: boolean;
    switched?: boolean;
  }) {
    const { online } = payload;

    if (!DownloadManager.isJsDownloadActive) {
      this.isOnline = online;
      this.clearReconnectGrace();
      return;
    }

    if (!online) {
      if (this.isOnline) {
        logger.log(
          "[DownloadOrchestrator] Connection lost during download; waiting for it to come back"
        );
      }
      this.isOnline = false;
      DownloadManager.notifyReconnecting(true);

      if (!this.reconnectGraceTimer) {
        this.reconnectGraceTimer = setTimeout(() => {
          this.reconnectGraceTimer = null;
          if (this.isOnline) return;

          if (!DownloadManager.isActiveDownloadReconnecting()) {
            this.isOnline = true;
            return;
          }

          void this.stopActiveDownloadForNoNetwork();
        }, NO_INTERNET_GRACE_MS);
      }
      return;
    }

    this.isOnline = true;
    this.clearReconnectGrace();

    const now = Date.now();
    if (now - this.lastReconnectAt < RECONNECT_DEBOUNCE_MS) return;
    this.lastReconnectAt = now;

    logger.log(
      "[DownloadOrchestrator] Connection available; resuming the active download"
    );
    DownloadManager.reconnectActiveDownload();
  }

  protected static async isAwaitingDebridReady(
    download: Download,
    signal?: AbortSignal
  ) {
    if (!download.awaitingDebrid) return true;

    try {
      if (
        download.downloader === Downloader.RealDebrid &&
        download.uri.startsWith("magnet:")
      ) {
        return await DownloadManager.prepareRealDebridDownload(
          download,
          signal
        );
      }
      await DownloadManager.validateDownloadUrl(download, signal);
      return true;
    } catch (error) {
      if (isDebridPendingError(error, download.downloader)) return false;

      throw error;
    }
  }

  protected static async restoreInterruptedDownload(download: Download | null) {
    if (!download) return;

    try {
      const restored = await this.activateDownload(download);
      if (restored) {
        const downloads = await this.getAllDownloads();
        await removeDownloadFromLayoutState(download, downloads);
        WindowManager.sendDownloadsUpdated();
      }
    } catch (error) {
      logger.error(
        "[DownloadOrchestrator] Could not restore the interrupted download",
        error
      );
    }
  }

  protected static async getDownloadsWithLayout() {
    const downloads = await this.getAllDownloads();
    const layoutState = await syncDownloadLayoutState(downloads);

    return { downloads, layoutState };
  }

  protected static isTerminalDownload(download: Download) {
    return ["removed", "complete", "seeding", "error"].includes(
      download.status ?? ""
    );
  }

  protected static normalizeAwaitingStartupDownload(download: Download) {
    if (!download.awaitingDebrid) return;
    if (this.isTerminalDownload(download)) {
      download.awaitingDebrid = false;
      download.debridAutoResume = false;
      download.debridQueueOnly = undefined;
      download.debridQueuePosition = undefined;
      download.debridPreparationDeadline = undefined;
      return;
    }
    download.status = "paused";
    download.queued = false;
    if (
      download.debridAutoResume === true &&
      (!Number.isFinite(download.debridPreparationDeadline) ||
        download.debridPreparationDeadline! <= Date.now())
    ) {
      download.debridAutoResume = false;
      download.debridQueueOnly = undefined;
      download.debridQueuePosition = undefined;
      download.debridPreparationDeadline = undefined;
    }
  }

  protected static normalizeStartupDownload(
    download: Download,
    queueInterrupted: boolean
  ): Download {
    const nextDownload = { ...download };
    if (nextDownload.extracting) nextDownload.extracting = false;
    if (nextDownload.pinnedToHero) nextDownload.pinnedToHero = false;
    this.normalizeAwaitingStartupDownload(nextDownload);
    if (nextDownload.status === "active") {
      nextDownload.status = "paused";
      nextDownload.queued = queueInterrupted;
    }
    if (this.isTerminalDownload(nextDownload) && nextDownload.queued)
      nextDownload.queued = false;
    return nextDownload;
  }
}
