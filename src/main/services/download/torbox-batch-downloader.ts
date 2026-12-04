import { type JsHttpDownloaderStatus } from "./js-http-downloader";
import { sampleJsBatchSpeed, INCOMPLETE_BATCH_PROGRESS_LIMIT } from "./js-http-downloader-helpers";
import { TorBoxBatchDownloaderLayer1 } from "./torbox-batch/torbox-batch-layer-1";
export * from "./torbox-batch/torbox-batch-shared";

export class TorBoxBatchDownloader extends TorBoxBatchDownloaderLayer1 {
  getDownloadStatus(): JsHttpDownloaderStatus {
    const files = this.getFiles();
    const bytesDownloaded = files.reduce(
      (sum, file) => sum + file.bytesDownloaded,
      0
    );
    const fileSize = files.reduce((sum, file) => sum + file.size, 0);
    this.speed = sampleJsBatchSpeed(this.speed, bytesDownloaded, 0, Date.now());
    const statuses = [...this.workers.values()].map((worker) =>
      worker.getDownloadStatus()
    );
    const isRecovering = statuses.some((status) => status?.isRecovering);
    const progress = fileSize ? bytesDownloaded / fileSize : 0;
    return {
      folderName: this.folderName,
      fileSize,
      progress:
        this.status === "complete"
          ? 1
          : Math.min(progress, INCOMPLETE_BATCH_PROGRESS_LIMIT),
      bytesDownloaded,
      downloadSpeed: this.status === "active" ? this.speed.batchSpeed : 0,
      status: this.status,
      numPeers: 0,
      numSeeds: 0,
      isReconnecting:
        this.isReconnecting ||
        statuses.some((status) => status?.isReconnecting),
      isRecovering,
      recoveryProgress: 0,
      resumeCapability: statuses.some(
        (status) => status?.resumeCapability === "unsupported"
      )
        ? "unsupported"
        : "supported",
    };
  }
}
