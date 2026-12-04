import { downloadsSublevel } from "@main/level";
import { DownloadManager } from "../download-manager";
import { WindowManager } from "../../window-manager";
import { logger } from "../../logger";
import { Downloader } from "@shared";
import { getDownloadId, isActiveLikeDownload, type Download } from "../../../../types";
import { getNormalizedDownloadLayoutState, getQueuedDownloadsOrderedByLayout, removeDownloadFromLayoutState, syncDownloadLayoutState } from "../../download-layout-state";
import { DownloadOrchestratorLayer4 } from "./orchestrator-layer-4";
import { getGameKey } from "./orchestrator-shared";

export class DownloadOrchestratorLayer5 extends DownloadOrchestratorLayer4 {
  static async acceptPreparedEpicDownload(download: Download) {
    if (download.downloader !== Downloader.Epic)
      throw new Error("Expected Epic download");
    const id = getDownloadId(download);
    const ticket = {};
    this.acceptedEpicActivations.set(id, ticket);
    let reserved = false;
    try {
      const accepted = await this.queueDownload(download);
      WindowManager.sendDownloadsUpdated();
      const activation = this.epicActivationTail
        .catch(() => undefined)
        .then(async () => {
          // An explicit Start retains its historical behavior: reserve the
          // selected game when idle, leaving existing queued items in place.
          const current = await this.getDownload(
            download.shop,
            download.objectId
          );
          if (
            this.acceptedEpicActivations.get(id) !== ticket ||
            current?.status !== "paused" ||
            !current.queued ||
            current.timestamp !== accepted.timestamp
          )
            return;
          const downloads = await this.getAllDownloads();
          if (
            this.acceptedEpicActivations.get(id) !== ticket ||
            downloads.some(isActiveLikeDownload)
          )
            return;
          const active = await this.activateDownload(
            current,
            undefined,
            undefined,
            ticket
          );
          if (!active) return;
          reserved = true;
          await removeDownloadFromLayoutState(
            active,
            await this.getAllDownloads()
          );
          WindowManager.sendDownloadsUpdated();
        });
      this.epicActivationTail = activation.catch((error) => {
        logger.error(
          "[DownloadOrchestrator] Failed to activate accepted Epic download",
          error
        );
      });
      await activation;
      return { ok: true };
    } finally {
      if (!reserved && this.acceptedEpicActivations.get(id) === ticket)
        this.acceptedEpicActivations.delete(id);
    }
  }

  static async enqueuePreparedDownload(download: Download) {
    // Capture intent before yielding: an idle queue stays manual, a running queue continues.
    const queuedDownload = {
      ...download,
      debridQueueOnly: !DownloadManager.hasActiveDownload(),
    };
    if (download.awaitingDebrid) {
      await this.saveAwaitingDebridDownload(queuedDownload);
    } else if (this.preparesRealDebridInBackground(download)) {
      void this.prepareAndStartDownload(queuedDownload).catch((error) => {
        logger.error("Failed to prepare queued download", error);
      });
    } else {
      await this.queueDownload(download);
    }
    WindowManager.sendDownloadsUpdated();

    return { ok: true };
  }

  protected static async saveDebridPreparationError(
    download: Download,
    isCurrent: () => boolean
  ) {
    if (!isCurrent()) return;
    await this.setDownloadPausedState(
      {
        ...download,
        awaitingDebrid: false,
        debridAutoResume: false,
        debridQueueOnly: undefined,
        debridQueuePosition: undefined,
        debridPreparationDeadline: undefined,
      },
      { status: "error" }
    );
    if (!isCurrent()) return;
    await syncDownloadLayoutState(await this.getAllDownloads());
    WindowManager.sendDownloadsUpdated();
  }

  protected static async expireDebridPreparation(download: Download) {
    const current = await this.getDownload(download.shop, download.objectId);
    if (
      !current?.awaitingDebrid ||
      current.debridAutoResume !== true ||
      current.status !== "paused" ||
      current.debridPreparationDeadline !== download.debridPreparationDeadline
    ) {
      return;
    }
    await downloadsSublevel.put(getGameKey(current), {
      ...current,
      queued: false,
      debridAutoResume: false,
      debridQueueOnly: undefined,
      debridQueuePosition: undefined,
      debridPreparationDeadline: undefined,
    });
    WindowManager.sendDownloadsUpdated();
  }

  protected static async waitForDebridReadiness(
    download: Download,
    signal: AbortSignal
  ): Promise<boolean> {
    signal.throwIfAborted();
    // The signal also stops this wait if a provider ignores cancellation.
    return new Promise<boolean>((resolve, reject) => {
      const onAbort = () => {
        signal.removeEventListener("abort", onAbort);
        reject(signal.reason);
      };
      signal.addEventListener("abort", onAbort, { once: true });
      this.isAwaitingDebridReady(download, signal).then(
        (ready) => {
          signal.removeEventListener("abort", onAbort);
          resolve(ready);
        },
        (error) => {
          signal.removeEventListener("abort", onAbort);
          reject(error);
        }
      );
    });
  }

  protected static async activateReadyDebridDownload(
    download: Download,
    isCurrent: () => boolean,
    signal: AbortSignal
  ) {
    if (!isCurrent()) return;
    const current = await this.getDownload(download.shop, download.objectId);
    if (
      !isCurrent() ||
      !current?.awaitingDebrid ||
      current.debridAutoResume !== true ||
      current.uri !== download.uri
    ) {
      return;
    }
    const readyDownload: Download = {
      ...current,
      realDebridTorrentId: download.realDebridTorrentId,
      awaitingDebrid: false,
      debridAutoResume: false,
      debridQueueOnly: undefined,
      debridPreparationDeadline: undefined,
    };
    if (current.debridQueueOnly) {
      await this.queueDownload(readyDownload);
      WindowManager.sendDownloadsUpdated();
      return;
    }
    const downloads = await this.getAllDownloads();
    if (!isCurrent()) return;
    const layout = await getNormalizedDownloadLayoutState(downloads);
    if (!isCurrent()) return;
    const hasActive = this.hasActiveTransfer(downloads);
    if (
      hasActive ||
      getQueuedDownloadsOrderedByLayout(downloads, layout).length > 0
    ) {
      await this.queueDownload(readyDownload);
      if (!isCurrent()) return;
      await this.activateNextQueuedDownload(undefined, {
        id: getDownloadId(readyDownload),
        isCurrent,
        signal,
      });
      WindowManager.sendDownloadsUpdated();
      return;
    }
    const activated = await this.activateDownload(
      readyDownload,
      isCurrent,
      signal
    );
    if (!activated || !isCurrent()) return;
    await removeDownloadFromLayoutState(
      readyDownload,
      await this.getAllDownloads()
    );
    WindowManager.sendDownloadsUpdated();
  }
}
