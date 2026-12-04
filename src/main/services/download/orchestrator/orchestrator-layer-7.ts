import { downloadsSublevel, levelKeys } from "@main/level";
import { withDownloadActivation } from "../download-activation";
import { DownloadManager } from "../download-manager";
import { WindowManager } from "../../window-manager";
import { Downloader } from "@shared";
import { GogDownloadService } from "../../stores/gog-download-service";
import { getBigPictureDownloadView, getDownloadId, isActiveLikeDownload, isCompletedLikeDownload, type Download, type GameShop } from "../../../../types";
import { removeDownloadFromLayoutState, setDownloadLayoutQueues } from "../../download-layout-state";
import { DownloadOrchestratorLayer6 } from "./orchestrator-layer-6";
import { getGameKey, withInsertedId } from "./orchestrator-shared";

export class DownloadOrchestratorLayer7 extends DownloadOrchestratorLayer6 {
  static async syncAfterDownloadRemoved(
    download: Pick<Download, "shop" | "objectId">
  ) {
    const downloads = await this.getAllDownloads();
    await removeDownloadFromLayoutState(download, downloads);
  }

  static async continueQueueAfterGogTransfer() {
    const downloads = await this.getAllDownloads();
    if (!this.hasActiveTransfer(downloads)) await this.startNextQueuedDownload(downloads);
  }

  static async cancelDownloadById(shop: GameShop, objectId: string, expectedTimestamp?: number, deleteGogFiles = false) {
    const download = await this.getDownload(shop, objectId);
    if (expectedTimestamp !== undefined && download?.timestamp !== expectedTimestamp) return false;
    this.acceptedEpicActivations.delete(levelKeys.game(shop, objectId));
    this.invalidateBackgroundStart(levelKeys.game(shop, objectId));
    if (!download) return false;
    if (download.downloader === Downloader.Gog) {
      const stopped = await GogDownloadService.cancelDownload(objectId, deleteGogFiles, download.timestamp);
      if (stopped) {
        await this.syncAfterDownloadRemoved({ shop, objectId });
        if (isActiveLikeDownload(download)) await this.continueQueueAfterGogTransfer();
      }
      return stopped;
    }

    const downloadId = getDownloadId(download);
    const wasActive = isActiveLikeDownload(download);

    await DownloadManager.cancelDownload(getGameKey(download));
    WindowManager.sendToAppWindows("on-download-progress", null);

    await downloadsSublevel.put(getGameKey(download), {
      ...download,
      status: "removed",
      queued: false,
      pinnedToHero: false,
      shouldSeed: false,
      extracting: false,
      awaitingDebrid: false,
      debridAutoResume: false,
      debridQueueOnly: undefined,
      debridQueuePosition: undefined,
      debridPreparationDeadline: undefined,
    });

    const downloads = await this.getAllDownloads();
    await removeDownloadFromLayoutState(
      { shop: download.shop, objectId: download.objectId },
      downloads.filter((entry) => getDownloadId(entry) !== downloadId)
    );

    if (wasActive) {
      await this.startNextQueuedDownload(
        downloads.filter((entry) => getDownloadId(entry) !== downloadId)
      );
      return true;
    }

    WindowManager.sendDownloadsUpdated();
    return true;
  }

  protected static preparePausedPlacement(
    download: Download,
    confirmed: boolean
  ) {
    if (
      isActiveLikeDownload(download) &&
      !DownloadManager.confirmPauseDownload(getGameKey(download), confirmed)
    )
      return false;
    this.invalidateBackgroundStart(getGameKey(download));
    download.debridAutoResume = false;
    download.debridQueueOnly = undefined;
    download.debridQueuePosition = undefined;
    download.debridPreparationDeadline = undefined;
    return true;
  }

  protected static async moveDownloadToQueue(
    download: Download,
    isHero: boolean,
    queueIds: string[],
    pausedIds: string[],
    targetIndex?: number
  ): Promise<boolean> {
    const downloadId = getDownloadId(download);
    if (isHero && isActiveLikeDownload(download) && download.downloader !== Downloader.Gog) {
      await DownloadManager.pauseDownload(getGameKey(download));
      WindowManager.sendToAppWindows("on-download-progress", null);
    }
    await this.setDownloadPausedState(download, { queued: true });

    const nextDownloads = await this.getAllDownloads();
    await setDownloadLayoutQueues(
      nextDownloads,
      withInsertedId(queueIds, downloadId, targetIndex),
      pausedIds
    );

    DownloadManager.clearQueueVerifyAttempt(download);

    if (isHero) {
      await this.startNextQueuedDownload(
        nextDownloads.filter((entry) => getDownloadId(entry) !== downloadId)
      );
    } else {
      WindowManager.sendDownloadsUpdated();
    }

    return true;
  }

  protected static async applyDownloadPlacement(
    shop: GameShop,
    objectId: string,
    targetArea: "hero" | "queue" | "paused",
    targetIndex?: number,
    confirmed = false
  ) {
    const download = await this.getDownload(shop, objectId);

    if (
      !download ||
      isCompletedLikeDownload(download) ||
      download.status === "removed"
    ) {
      return false;
    }

    if (download.awaitingDebrid && targetArea !== "paused") return false;

    if (
      targetArea === "paused" &&
      !this.preparePausedPlacement(download, confirmed)
    )
      return false;

    const { downloads, layoutState } = await this.getDownloadsWithLayout();
    const currentActiveDownload =
      downloads.find(
        (entry) =>
          isActiveLikeDownload(entry) &&
          getDownloadId(entry) !== getDownloadId(download)
      ) ?? null;
    const view = getBigPictureDownloadView(downloads, layoutState);
    const downloadId = getDownloadId(download);
    const isHero = view.heroId === downloadId;
    const queueIds = view.queueIds.filter((id) => id !== downloadId);
    const pausedIds = view.pausedIds.filter((id) => id !== downloadId);

    if (targetArea === "hero") {
      if (currentActiveDownload) {
        await this.pauseDownload(currentActiveDownload, {
          reason: "paused",
          queueActiveReplacement: true,
          startNextQueued: false,
        });
      }

      const activated = await this.activateDownload(download);
      if (!activated) {
        await this.restoreInterruptedDownload(currentActiveDownload);
        return false;
      }
      const nextDownloads = await this.getAllDownloads();
      await setDownloadLayoutQueues(nextDownloads, queueIds, pausedIds);
      WindowManager.sendDownloadsUpdated();
      return true;
    }

    if (targetArea === "queue") {
      return this.moveDownloadToQueue(
        download,
        isHero,
        queueIds,
        pausedIds,
        targetIndex
      );
    }

    if (isHero && isActiveLikeDownload(download)) {
      await this.pauseDownload(download, {
        reason: "paused",
        startNextQueued: true,
      });
    } else {
      await this.setDownloadPausedState(download, { queued: false });
    }

    const nextDownloads = await this.getAllDownloads();
    await setDownloadLayoutQueues(
      nextDownloads,
      queueIds,
      withInsertedId(pausedIds, downloadId, targetIndex)
    );
    WindowManager.sendDownloadsUpdated();

    return true;
  }

  static async moveDownloadPlacement(
    shop: GameShop,
    objectId: string,
    targetArea: "hero" | "queue" | "paused",
    targetIndex?: number,
    confirmed = false
  ) {
    this.acceptedEpicActivations.delete(levelKeys.game(shop, objectId));
    const download = await this.getDownload(shop, objectId);
    if (download?.awaitingDebrid && targetArea !== "paused") {
      // Prepare outside the activation lock, just like the normal Resume action.
      return this.resumeDownload(
        shop,
        objectId,
        targetArea === "queue" ? "queue" : "interruptActive",
        targetIndex
      );
    }
    const move = () =>
      this.applyDownloadPlacement(
        shop,
        objectId,
        targetArea,
        targetIndex,
        confirmed
      );
    return targetArea === "hero" ? withDownloadActivation(move) : move();
  }
}
