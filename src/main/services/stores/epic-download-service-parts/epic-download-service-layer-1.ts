import type { Download, DownloadProgress, StoreDownloadProgress } from "@types";
import { levelKeys } from "@main/level";
import { WindowManager } from "@main/services/window-manager";
import type { ActiveEpicDownload } from "./epic-download-service-shared";

export class EpicDownloadServiceImplLayer1 {
  protected readonly activeDownloads = new Map<string, ActiveEpicDownload>();

  public getActiveDownloads(): StoreDownloadProgress[] {
    return Array.from(this.activeDownloads.values()).map((d) => d.progress);
  }

  protected emitProgress(
    entry: ActiveEpicDownload,
    downloadRecord?: Download | null
  ) {
    WindowManager.sendToAppWindows(
      "on-store-download-progress",
      entry.progress
    );

    if (!downloadRecord) return;
    const gameId = levelKeys.game("epic", entry.appName);
    const packet: DownloadProgress = {
      downloadSpeed: entry.progress.speedBytesPerSecond ?? 0,
      timeRemaining: -1,
      numPeers: 0,
      numSeeds: 0,
      isDownloadingMetadata: entry.progress.status === "preparing",
      isCheckingFiles: false,
      progress: entry.progress.progress,
      gameId,
      download: downloadRecord,
    };
    WindowManager.sendToAppWindows("on-download-progress", packet);
  }
}
