import { downloadsSublevel } from "@main/level";
import { withDownloadActivation } from "../download-activation";
import { DownloadManager } from "../download-manager";
import { isDebridPendingError } from "../debrid-files";
import { WindowManager } from "../../window-manager";
import { logger } from "../../logger";
import { Downloader } from "@shared";
import { GogDownloadService } from "../../stores/gog-download-service";
import { getDownloadId, type Download } from "../../../../types";
import { getNextQueuedDownloadFromLayout, getNormalizedDownloadLayoutState, setDownloadLayoutQueues } from "../../download-layout-state";
import { DownloadOrchestratorLayer1 } from "./orchestrator-layer-1";
import { getGameKey } from "./orchestrator-shared";

export class DownloadOrchestratorLayer2 extends DownloadOrchestratorLayer1 {
  protected static async activateDownload(
    download: Download,
    isCurrent: () => boolean = () => true,
    signal?: AbortSignal,
    acceptedTicket?: object,
    detach?: (preparation: Promise<unknown>) => void
  ): Promise<Download | null> {
    if (!signal) {
      const preparation = this.beginPreparation(getGameKey(download));
      let detached: Promise<unknown> | undefined;
      try {
        return await this.activateDownload(
          download,
          () => isCurrent() && preparation.isCurrent(),
          preparation.signal,
          acceptedTicket,
          (task) => {
            detached = task;
          }
        );
      } finally {
        // Accepted Epic preparation outlives activation and keeps its signal.
        if (detached)
          void detached.then(preparation.dispose, preparation.dispose);
        else preparation.dispose();
      }
    }
    if (!isCurrent()) return null;
    const downloadId = getDownloadId(download);
    if (
      acceptedTicket &&
      this.acceptedEpicActivations.get(downloadId) !== acceptedTicket
    )
      return null;
    // A repeated manual action must retain the downloader already owning this slot.
    if (DownloadManager.hasRunningDownload(getGameKey(download)) ||
        (download.downloader === Downloader.Gog && GogDownloadService.isRunning(download.objectId))) {
      return download;
    }
    if (!acceptedTicket) this.acceptedEpicActivations.delete(downloadId);
    const activeDownload: Download = {
      ...download,
      awaitingDebrid: false,
      debridAutoResume: false,
      debridQueueOnly: undefined,
      debridQueuePosition: undefined,
      debridPreparationDeadline: undefined,
      status: "active",
      queued: false,
      pinnedToHero: false,
      extracting: false,
      extractionProgress: 0,
      timestamp: Date.now(),
    };

    await downloadsSublevel.put(getGameKey(download), activeDownload);
    if (!isCurrent()) return null;
    if (
      acceptedTicket &&
      this.acceptedEpicActivations.get(downloadId) !== acceptedTicket
    )
      return null;

    const prepare = async (): Promise<Download | null> => {
      try {
        await DownloadManager.resumeDownload(activeDownload, signal);
      } catch (error) {
        if (acceptedTicket) {
          const current = await this.getDownload(
            download.shop,
            download.objectId
          );
          // A failed Epic startup parks its own record as paused; while the
          // ticket is current no user pause or cancel has replaced it.
          if (
            !isCurrent() ||
            this.acceptedEpicActivations.get(downloadId) !== acceptedTicket ||
            (current?.status !== "active" && current?.status !== "paused") ||
            current.timestamp !== activeDownload.timestamp
          )
            return null;
          await DownloadManager.handleRuntimeDownloadError(downloadId, error);
          return null;
        }
        if (isDebridPendingError(error, download.downloader)) {
          if (!isCurrent()) return null;
          await this.saveAwaitingDebridDownload(
            {
              ...activeDownload,
              debridAutoResume: download.debridAutoResume,
              debridPreparationDeadline: download.debridPreparationDeadline,
            },
            isCurrent
          );
          return null;
        }

        if (!isCurrent()) return null;
        await downloadsSublevel.put(getGameKey(download), {
          ...activeDownload,
          status: "error",
          queued: false,
          awaitingDebrid: false,
          debridAutoResume: false,
          debridQueueOnly: undefined,
          debridQueuePosition: undefined,
          debridPreparationDeadline: undefined,
        });

        const downloads = await this.getAllDownloads();
        const layoutState = await getNormalizedDownloadLayoutState(downloads);
        await setDownloadLayoutQueues(
          downloads,
          layoutState.queueOrder.filter((id) => id !== downloadId),
          [
            downloadId,
            ...layoutState.pausedOrder.filter((id) => id !== downloadId),
          ]
        );

        WindowManager.sendDownloadsUpdated();
        throw error;
      } finally {
        if (
          acceptedTicket &&
          this.acceptedEpicActivations.get(downloadId) === acceptedTicket
        )
          this.acceptedEpicActivations.delete(downloadId);
      }
      return activeDownload;
    };
    if (!acceptedTicket) return prepare();
    const preparation = prepare().catch((error) =>
      logger.error(
        "[DownloadOrchestrator] Accepted Epic preparation failed",
        error
      )
    );
    detach?.(preparation);
    return activeDownload;
  }

  protected static async activateNextQueuedDownload(
    downloads?: Download[],
    prepared?: { id: string; isCurrent: () => boolean; signal: AbortSignal }
  ) {
    if (prepared && !prepared.isCurrent()) return null;
    const currentDownloads = downloads ?? (await this.getAllDownloads());
    if (this.hasActiveTransfer(currentDownloads)) return null;
    const layoutState =
      await getNormalizedDownloadLayoutState(currentDownloads);
    if (DownloadManager.hasActiveDownload()) return null;
    const nextDownload = getNextQueuedDownloadFromLayout(
      currentDownloads,
      layoutState
    );
    if (!nextDownload) {
      WindowManager.sendDownloadsUpdated();
      return null;
    }
    const nextPreparation =
      prepared?.id === getDownloadId(nextDownload) ? prepared : undefined;
    const activated = await this.activateDownload(
      nextDownload,
      nextPreparation?.isCurrent,
      nextPreparation?.signal
    );
    if (activated) {
      WindowManager.sendDownloadsUpdated();
      return nextDownload;
    }
    return this.activateNextQueuedDownload(
      await this.getAllDownloads(),
      prepared
    );
  }

  protected static startNextQueuedDownload(downloads?: Download[]) {
    return withDownloadActivation(() =>
      this.activateNextQueuedDownload(downloads)
    );
  }
}
