import { downloadsSublevel, levelKeys } from "@main/level";
import { withDownloadActivation } from "../download-activation";
import { DownloadManager } from "../download-manager";
import { isDebridPendingError } from "../debrid-files";
import { WindowManager } from "../../window-manager";
import { logger } from "../../logger";
import { Downloader } from "@shared";
import { getDownloadId, isActiveLikeDownload, type Download, type GameShop } from "../../../../types";
import { removeDownloadFromLayoutState } from "../../download-layout-state";
import { DownloadOrchestratorLayer5 } from "./orchestrator-layer-5";
import { ResumeIntent, getGameKey, DEBRID_PREPARATION_WINDOW_MS, DEBRID_READINESS_POLL_MS } from "./orchestrator-shared";

export class DownloadOrchestratorLayer6 extends DownloadOrchestratorLayer5 {
  protected static async startDebridReadinessPoll(
    download: Download,
    now: number
  ) {
    if (
      download.status !== "paused" ||
      !download.awaitingDebrid ||
      download.debridAutoResume !== true
    ) {
      return null;
    }
    const key = getGameKey(download);
    const deadline = download.debridPreparationDeadline;
    if (!Number.isFinite(deadline) || deadline! <= now) {
      this.invalidateBackgroundStart(key);
      await this.expireDebridPreparation(download);
      return null;
    }
    if (
      !this.isOnline ||
      this.preparationControllers.has(key) ||
      now - (this.lastDebridPollAt.get(key) ?? -Infinity) <
        DEBRID_READINESS_POLL_MS
    ) {
      return null;
    }
    this.lastDebridPollAt.set(key, now);
    const preparation = this.beginPreparation(key);
    const timer = setTimeout(
      () => preparation.controller.abort(),
      Math.max(0, deadline! - now)
    );
    const poll = async () => {
      try {
        const ready = await this.waitForDebridReadiness(
          download,
          preparation.signal
        );
        clearTimeout(timer);
        if (!preparation.isCurrent()) return;
        if (!ready) {
          const current = await this.getDownload(
            download.shop,
            download.objectId
          );
          if (!preparation.isCurrent() || !current?.debridAutoResume) return;
          // Preparation can discover the cloud torrent ID before its files.
          await downloadsSublevel.put(key, {
            ...current,
            realDebridTorrentId: download.realDebridTorrentId,
          });
          return;
        }
        const activate = withDownloadActivation(() =>
          this.activateReadyDebridDownload(
            download,
            preparation.isCurrent,
            preparation.signal
          )
        );
        await activate;
      } catch (error) {
        if (!preparation.hasCurrentVersion()) return;
        if (preparation.signal.aborted) {
          await this.expireDebridPreparation(download);
          return;
        }
        if (isDebridPendingError(error, download.downloader)) return;
        await this.saveDebridPreparationError(download, preparation.isCurrent);
        logger.error("Failed to prepare pending debrid download", error);
      } finally {
        clearTimeout(timer);
        preparation.dispose();
      }
    };
    return { result: poll() };
  }

  static async pollAwaitingDebridDownloads(now = Date.now()) {
    if (this.isShuttingDown) return;
    const downloads = await this.getAllDownloads();
    const polls = await Promise.all(
      downloads.map((download) => this.startDebridReadinessPoll(download, now))
    );
    await Promise.allSettled(
      polls.flatMap((poll) => (poll ? [poll.result] : []))
    );
  }

  protected static async activateResumedDownload(
    readyDownload: Download,
    strategy: ResumeIntent,
    isCurrent: () => boolean,
    signal: AbortSignal
  ) {
    if (!isCurrent()) return false;
    const downloads = await this.getAllDownloads();
    if (!isCurrent()) return false;
    const currentActiveDownload =
      downloads.find(
        (entry) =>
          isActiveLikeDownload(entry) &&
          getDownloadId(entry) !== getDownloadId(readyDownload)
      ) ?? null;

    if (
      strategy === "queue" ||
      (currentActiveDownload && strategy === "queueIfActive")
    ) {
      await this.queueDownload(
        {
          ...readyDownload,
          debridAutoResume: false,
          debridQueueOnly: undefined,
          debridPreparationDeadline: undefined,
        },
        { toFront: strategy !== "queue" }
      );
      if (strategy === "queue" && !readyDownload.debridQueueOnly) {
        await this.activateNextQueuedDownload(undefined, {
          id: getDownloadId(readyDownload),
          isCurrent,
          signal,
        });
      }
      WindowManager.sendDownloadsUpdated();
      return true;
    }

    if (currentActiveDownload) {
      await this.pauseDownload(currentActiveDownload, {
        reason: "paused",
        startNextQueued: false,
      });
    }

    const activated = await this.activateDownload(
      readyDownload,
      isCurrent,
      signal
    );
    if (!activated) {
      if (!isCurrent()) return false;
      await this.restoreInterruptedDownload(currentActiveDownload);
      return false;
    }
    const nextDownloads = await this.getAllDownloads();
    await removeDownloadFromLayoutState(readyDownload, nextDownloads);
    WindowManager.sendDownloadsUpdated();

    return true;
  }

  protected static async resumeDownloadWithPreparation(
    shop: GameShop,
    objectId: string,
    strategy: ResumeIntent,
    isCurrent: () => boolean,
    signal: AbortSignal,
    targetIndex?: number
  ) {
    const download = await this.getDownload(shop, objectId);

    if (
      !download ||
      !["paused", "active", "error"].includes(download.status ?? "") ||
      (download.progress === 1 && download.downloader !== Downloader.Epic)
    ) {
      return false;
    }

    if (!isCurrent()) return false;
    const resumingDownload: Download = {
      ...download,
      debridAutoResume: true,
      debridQueueOnly:
        strategy === "queue" && !DownloadManager.hasActiveDownload(),
      debridQueuePosition: strategy === "queue" ? targetIndex : undefined,
      debridPreparationDeadline: Date.now() + DEBRID_PREPARATION_WINDOW_MS,
    };
    try {
      if (!(await this.isAwaitingDebridReady(resumingDownload, signal))) {
        await this.saveAwaitingDebridDownload(resumingDownload, isCurrent);
        return false;
      }
    } catch (error) {
      if (!isCurrent()) return false;
      await this.saveDebridPreparationError(resumingDownload, isCurrent);
      throw error;
    }
    if (!isCurrent()) return false;
    const readyDownload = {
      ...resumingDownload,
      awaitingDebrid: false,
    };

    return withDownloadActivation(() =>
      this.activateResumedDownload(readyDownload, strategy, isCurrent, signal)
    );
  }

  static async resumeDownload(
    shop: GameShop,
    objectId: string,
    strategy: ResumeIntent = "interruptActive",
    targetIndex?: number
  ) {
    const preparation = this.beginPreparation(levelKeys.game(shop, objectId));
    try {
      return await this.resumeDownloadWithPreparation(
        shop,
        objectId,
        strategy,
        preparation.isCurrent,
        preparation.signal,
        targetIndex
      );
    } finally {
      preparation.dispose();
    }
  }

  static async pauseDownloadById(
    shop: GameShop,
    objectId: string,
    confirmed = false
  ) {
    const key = levelKeys.game(shop, objectId);
    if (!DownloadManager.confirmPauseDownload(key, confirmed)) return false;
    this.invalidateBackgroundStart(key);
    const download = await this.getDownload(shop, objectId);
    if (!download) return false;

    await this.pauseDownload(download, {
      reason: "paused",
      startNextQueued: true,
    });

    return true;
  }
}
