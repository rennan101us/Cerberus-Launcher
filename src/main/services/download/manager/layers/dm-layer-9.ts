import { Downloader } from "@shared";
import { WindowManager } from "../../../window-manager";
import type { Download, DownloadProgress } from "@types";
import { calculateETA } from "../../helpers";
import path from "node:path";
import fs from "node:fs";
import { logger } from "../../../logger";
import { downloadsSublevel } from "@main/level";
import { TorBoxBatchDownloader } from "../../torbox-batch-downloader";
import { clampProgress, getJsBatchProgress, sampleJsBatchSpeed } from "../../js-http-downloader-helpers";
import { DownloadManagerLayer8 } from "./dm-layer-8";

export class DownloadManagerLayer9 extends DownloadManagerLayer8 {
  protected static async getDownloadStatusFromJs(): Promise<DownloadProgress | null> {
    if (!this.downloadingGameId) return null;

    const downloadId = this.downloadingGameId;
    const generation = this.startGeneration;
    const downloader = this.jsDownloader;
    const isCurrent = () =>
      this.startGeneration === generation &&
      this.downloadingGameId === downloadId &&
      this.jsDownloader === downloader;

    // Return a "preparing" status while fetching download options
    if (this.isPreparingDownload) {
      try {
        const download = await downloadsSublevel.get(downloadId);
        if (!download || !isCurrent()) return null;

        return {
          numPeers: 0,
          numSeeds: 0,
          downloadSpeed: 0,
          timeRemaining: -1,
          isDownloadingMetadata: true, // Use this to indicate "preparing"
          isCheckingFiles: false,
          progress: 0,
          gameId: downloadId,
          download,
        };
      } catch {
        return null;
      }
    }

    if (!this.jsDownloader) return null;

    const status = this.jsDownloader.getDownloadStatus();
    if (!status) return null;

    try {
      const download = await downloadsSublevel.get(downloadId);
      if (!download || !isCurrent()) return null;

      let { progress, bytesDownloaded, fileSize, folderName } = status;
      let downloadSpeed = status.downloadSpeed;
      let files =
        downloader instanceof TorBoxBatchDownloader
          ? downloader.getFiles()
          : download.files;
      let batchFilesTotal: number | undefined;
      let batchFilesDownloaded: number | undefined;

      if (this.jsBatch?.downloadId === downloadId) {
        const batch = this.jsBatch;
        const batchDone =
          batch.currentIndex >= batch.entries.length &&
          status.status === "complete";

        batchFilesTotal = batch.entries.length;
        if (batch.provider === "hoster") {
          const activeEntry = batch.entries[batch.activeIndex];
          if (
            activeEntry &&
            batch.activeIndex === batch.currentIndex &&
            status.fileSize > 0
          ) {
            activeEntry.size = status.fileSize;
          }
          batch.totalBytes = this.estimateHosterPartsBytes(batch);
        }
        if (
          batch.provider === "torBox" ||
          batch.provider === "realDebrid" ||
          batch.provider === "hoster"
        ) {
          files = batch.entries.map((entry, index) => {
            const previous = download.files?.find(
              (file) => file.index === (entry.fileId ?? entry.fileIndex)
            );
            const completed = index < batch.currentIndex;
            let entryBytes = previous?.bytesDownloaded ?? 0;
            if (completed) entryBytes = entry.size ?? 0;
            else if (index === batch.activeIndex)
              entryBytes = status.bytesDownloaded;
            return {
              index: (entry.fileId ?? entry.fileIndex)!,
              path: entry.filename,
              size: entry.size ?? 0,
              bytesDownloaded: entryBytes,
              completed,
            };
          });
        }

        if (batchDone) {
          this.jsBatch = null;
          progress = 1;
          bytesDownloaded = batch.completedBytes;
          fileSize = batch.totalBytes;
          folderName = batch.rootFolderName ?? folderName;
          batchFilesDownloaded = batchFilesTotal;
        } else {
          if (status.status === "complete") {
            status.status = "active";
          }

          const batchProgress = getJsBatchProgress({
            currentIndex: batch.currentIndex,
            activeIndex: batch.activeIndex,
            completedBytes: batch.completedBytes,
            totalBytes: batch.totalBytes,
            entryCount: batch.entries.length,
            fileBytes: status.bytesDownloaded,
            fileProgress: status.progress,
          });
          progress = batchProgress.progress;
          const currentBytes = batchProgress.currentBytes;
          bytesDownloaded = batch.completedBytes + currentBytes;
          fileSize = batch.totalBytes || fileSize;
          folderName =
            batch.rootFolderName ??
            batch.entries[batch.currentIndex]?.filename ??
            folderName;
          batchFilesDownloaded = batch.currentIndex;

          // Compute batch-level speed so small files don't reset the reading
          const speedSample = sampleJsBatchSpeed(
            batch,
            bytesDownloaded,
            status.isRecovering ? 0 : status.downloadSpeed,
            Date.now()
          );
          batch.lastSpeedUpdate = speedSample.lastSpeedUpdate;
          batch.bytesAtLastSpeedUpdate = speedSample.bytesAtLastSpeedUpdate;
          batch.batchSpeed = speedSample.batchSpeed;
          downloadSpeed = batch.batchSpeed;
        }
      }

      progress = clampProgress(progress);

      const effectiveFileSize = fileSize > 0 ? fileSize : download.fileSize;

      if (
        status.status === "complete" &&
        folderName &&
        folderName.toLowerCase().endsWith(".torrent")
      ) {
        const torrentFilePath = path.join(download.downloadPath, folderName);
        if (fs.existsSync(torrentFilePath)) {
          try {
            const { parseTorrentFileToMagnet } = await import(
              "../../torrent-file-helper"
            );
            const { magnetUri } = await parseTorrentFileToMagnet(
              torrentFilePath
            );
            if (magnetUri && magnetUri.startsWith("magnet:")) {
              logger.log(
                `[DownloadManager] Downloaded .torrent via HTTP (${folderName}); handing off to Torrent downloader`
              );
              await fs.promises.unlink(torrentFilePath).catch(() => {});
              const handoffDownload: Download = {
                ...download,
                uri: magnetUri,
                downloader: Downloader.Torrent,
                status: "active",
                progress: 0,
                bytesDownloaded: 0,
                fileSize: null,
                folderName: null,
                files: undefined,
                queued: false,
                timestamp: Date.now(),
              };
              await downloadsSublevel.put(downloadId, handoffDownload);
              WindowManager.sendDownloadsUpdated();
              void this.startDownload(handoffDownload).catch((err) => {
                logger.error(
                  `[DownloadManager] Failed to start handed-off torrent for ${downloadId}`,
                  err
                );
              });
              return null;
            }
          } catch (err) {
            logger.warn(
              `[DownloadManager] Failed to parse downloaded .torrent (${torrentFilePath}), keeping file`,
              err
            );
          }
        }
      }

      const updatedDownload = {
        ...download,
        files,
        bytesDownloaded,
        fileSize: effectiveFileSize,
        progress,
        folderName,
        status:
          status.status === "complete"
            ? ("complete" as const)
            : ("active" as const),
      };

      if (status.status === "active" || status.status === "complete") {
        await downloadsSublevel.put(downloadId, updatedDownload);
      }

      if (!isCurrent()) return null;

      return {
        numPeers: 0,
        numSeeds: 0,
        downloadSpeed,
        timeRemaining: calculateETA(
          effectiveFileSize ?? 0,
          bytesDownloaded,
          downloadSpeed
        ),
        isDownloadingMetadata: false,
        isCheckingFiles: false,
        isReconnecting: status.isReconnecting,
        isRecovering: status.isRecovering,
        recoveryProgress: status.recoveryProgress,
        progress,
        gameId: downloadId,
        download: updatedDownload,
        batchFilesTotal,
        batchFilesDownloaded,
      };
    } catch (err) {
      logger.error("[DownloadManager] Error getting JS download status:", err);
      return null;
    }
  }
}
