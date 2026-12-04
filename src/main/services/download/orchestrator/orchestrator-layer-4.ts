import { downloadsSublevel } from "@main/level";
import { withDownloadActivation } from "../download-activation";
import { DownloadManager } from "../download-manager";
import { isDebridPendingError } from "../debrid-files";
import { WindowManager } from "../../window-manager";
import { Downloader } from "@shared";
import { getDownloadId, isActiveLikeDownload, type Download } from "../../../../types";
import { getNextQueuedDownloadFromLayout, getNormalizedDownloadLayoutState, syncDownloadLayoutState } from "../../download-layout-state";
import { DownloadOrchestratorLayer3 } from "./orchestrator-layer-3";
import { getGameKey } from "./orchestrator-shared";

export class DownloadOrchestratorLayer4 extends DownloadOrchestratorLayer3 {
  static async bootstrapDownloadsOnStartup() {
    const downloads = await this.getAllDownloads();
    let interruptedDownloadId: string | null = null;

    const changedDownloads = downloads
      .map((download) => {
        const nextDownload = this.normalizeStartupDownload(
          download,
          interruptedDownloadId == null
        );
        if (download.status === "active" && !download.awaitingDebrid)
          interruptedDownloadId ??= getDownloadId(nextDownload);
        return { download, nextDownload };
      })
      .filter(({ download, nextDownload }) =>
        Object.keys(nextDownload).some(
          (key) => download[key] !== nextDownload[key]
        )
      );
    await Promise.all(
      changedDownloads.map(({ nextDownload }) =>
        downloadsSublevel.put(getGameKey(nextDownload), nextDownload)
      )
    );

    const normalizedDownloads = await this.getAllDownloads();
    await syncDownloadLayoutState(normalizedDownloads);

    if (interruptedDownloadId) {
      return (
        normalizedDownloads.find(
          (download) => getDownloadId(download) === interruptedDownloadId
        ) ?? null
      );
    }

    const layoutState =
      await getNormalizedDownloadLayoutState(normalizedDownloads);
    return getNextQueuedDownloadFromLayout(normalizedDownloads, layoutState);
  }

  static async getLayoutState() {
    const downloads = await this.getAllDownloads();
    return syncDownloadLayoutState(downloads);
  }

  protected static async prepareRealDebridForQueue(
    download: Download,
    isCurrent: () => boolean,
    signal?: AbortSignal
  ): Promise<boolean> {
    if (
      download.downloader !== Downloader.RealDebrid ||
      !download.uri.startsWith("magnet:")
    ) {
      return true;
    }

    try {
      const ready = await DownloadManager.prepareRealDebridDownload(
        download,
        signal
      );
      if (!isCurrent()) return false;
      if (!ready) {
        await this.saveAwaitingDebridDownload(download, isCurrent);
        return false;
      }
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      if (isDebridPendingError(error, download.downloader)) {
        await this.saveAwaitingDebridDownload(download, isCurrent);
        return false;
      }
      await downloadsSublevel.put(getGameKey(download), {
        ...download,
        status: "error",
        queued: false,
        awaitingDebrid: false,
        debridAutoResume: false,
        debridQueueOnly: undefined,
        debridQueuePosition: undefined,
        debridPreparationDeadline: undefined,
      });
      WindowManager.sendDownloadsUpdated();
      throw error;
    }
  }

  static async startPreparedDownload(
    download: Download,
    isCurrent: () => boolean = () => true,
    signal?: AbortSignal,
    options?: { replaceRemoved?: boolean }
  ): Promise<{ ok: boolean }> {
    if (!signal) {
      const preparation = this.beginPreparation(getGameKey(download));
      try {
        return await this.startPreparedDownload(
          download,
          () => isCurrent() && preparation.isCurrent(),
          preparation.signal,
          options
        );
      } finally {
        preparation.dispose();
      }
    }
    if (!(await this.prepareRealDebridForQueue(download, isCurrent, signal))) {
      return { ok: true };
    }
    return withDownloadActivation(async () => {
      if (!isCurrent()) return { ok: true };
      const current = await this.getDownload(download.shop, download.objectId);
      if (!isCurrent()) return { ok: true };
      if (current) {
        const isAgentRetry = download.agentPreparationId && current.agentPreparationId &&
          (current.status === "error" || current.status === "removed");
        const canReplaceRemoved = options?.replaceRemoved && current.status === "removed";
        if (
          isActiveLikeDownload(current) ||
          (download.agentPreparationId && current.queued) ||
          (options?.replaceRemoved && !canReplaceRemoved) ||
          (this.isTerminalDownload(current) && !isAgentRetry && !canReplaceRemoved)
        ) {
          return { ok: true };
        }
      }
      await this.queueDownload(download);
      if (!isCurrent()) return { ok: true };
      // Read the slot after preparation and queue persistence. Completion can
      // happen during either wait, including after its empty-queue check.
      if (!download.debridQueueOnly) {
        await this.activateNextQueuedDownload(undefined, {
          id: getDownloadId(download),
          isCurrent,
          signal,
        });
      }
      WindowManager.sendDownloadsUpdated();
      return { ok: true };
    });
  }

  protected static beginBackgroundPreparation(
    download: Download,
    request: symbol
  ) {
    const key = getGameKey(download);
    return withDownloadActivation(async () => {
      try {
        const current = await this.getDownload(
          download.shop,
          download.objectId
        );
        if (this.pendingBackgroundStarts.get(key) !== request) return null;
        if (
          current &&
          (isActiveLikeDownload(current) || this.isTerminalDownload(current))
        ) {
          return null;
        }
        const preparation = this.beginPreparation(key);
        try {
          // Persist waiting intent before readiness so completion and restart cannot
          // pick an item whose files are still being prepared.
          await this.saveAwaitingDebridDownload(
            download,
            preparation.isCurrent
          );
          return preparation;
        } catch (error) {
          preparation.dispose();
          throw error;
        }
      } finally {
        if (this.pendingBackgroundStarts.get(key) === request) {
          this.pendingBackgroundStarts.delete(key);
        }
      }
    });
  }

  static async prepareAndStartDownload(download: Download) {
    if (this.isShuttingDown) return;
    const request = Symbol();
    this.pendingBackgroundStarts.set(getGameKey(download), request);
    const preparation = await this.beginBackgroundPreparation(
      download,
      request
    );
    if (!preparation) return;
    try {
      if (!preparation.isCurrent()) return;
      await this.startPreparedDownload(
        download,
        preparation.isCurrent,
        preparation.signal
      );
    } catch (error) {
      if (preparation.isCurrent()) throw error;
    } finally {
      preparation.dispose();
    }
  }
}
