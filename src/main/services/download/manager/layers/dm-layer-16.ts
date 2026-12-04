import { announceDownloadComplete } from "../../../agent/tasks/agent-download-speech";
import { updateGameRecord } from "@main/services/game-record-updater";
import { Downloader, FILE_EXTENSIONS_TO_EXTRACT } from "@shared";
import { publishDownloadCompleteNotification } from "../../../notifications";
import type { Download, Game, UserPreferences } from "@types";
import path from "node:path";
import fs from "node:fs";
import { logger } from "../../../logger";
import { db, gamesSublevel, levelKeys } from "@main/level";
import { GameFilesManager } from "../../../game-files-manager";
import { getDirectorySize } from "@main/events/helpers/get-directory-size";
import { DownloadManagerLayer15 } from "./dm-layer-15";

export class DownloadManagerLayer16 extends DownloadManagerLayer15 {
  protected static async handleExtraction(download: Download, game: Game) {
    const gameFilesManager = new GameFilesManager(game.shop, game.objectId);
    const extractionPath = download.folderName
      ? path.join(download.downloadPath, download.folderName)
      : null;

    if (!extractionPath || !fs.existsSync(extractionPath)) {
      await gameFilesManager
        .failMissingExtractionSource(extractionPath ?? undefined)
        .catch((error) => {
          logger.error(
            "[DownloadManager] Failed to persist extraction failure state",
            error
          );
        });
      return;
    }

    const extractionStats = fs.statSync(extractionPath);

    if (
      extractionStats.isFile() &&
      FILE_EXTENSIONS_TO_EXTRACT.some((ext) =>
        download.folderName?.toLowerCase().endsWith(ext)
      )
    ) {
      await gameFilesManager.extractDownloadedFile().catch((error) => {
        logger.error(
          "[DownloadManager] Failed to extract downloaded file",
          error
        );
        return gameFilesManager.failExtraction(error).catch((failError) => {
          logger.error(
            "[DownloadManager] Failed to persist extraction failure state",
            failError
          );
        });
      });
    } else if (extractionStats.isDirectory()) {
      await gameFilesManager
        .extractFilesInDirectory(extractionPath)
        .then(async (success) => {
          if (success) {
            await this.sanitizeDownloadedFolder(download, extractionPath);
            if (process.platform === "darwin") {
              void import("../../../crossover/fitgirl-installer-helpers")
                .then(({ autoFixFitGirlRepack }) => {
                  autoFixFitGirlRepack(extractionPath);
                })
                .catch(() => {});
            }
            await gameFilesManager.setExtractionComplete();
          }
        })
        .catch((error) => {
          logger.error(
            "[DownloadManager] Failed to extract files in directory",
            error
          );
          return gameFilesManager.failExtraction(error).catch((failError) => {
            logger.error(
              "[DownloadManager] Failed to persist extraction failure state",
              failError
            );
          });
        });
    } else if (extractionStats.isFile()) {
      await gameFilesManager
        .handleUnsupportedExtraction(extractionPath, { notify: false })
        .catch((error) => {
          logger.error(
            "[DownloadManager] Failed to handle unsupported extraction format",
            error
          );
        });
    } else {
      await gameFilesManager
        .failExtraction(
          new Error(
            `Invalid extraction source type for "${download.folderName ?? "unknown"}"`
          )
        )
        .catch((error) => {
          logger.error(
            "[DownloadManager] Failed to persist extraction failure state",
            error
          );
        });
    }
  }

  protected static async handleDownloadCompletion(
    download: Download,
    game: Game,
    gameId: string
  ) {
    if (download.downloader === Downloader.Epic) {
      if (
        !this.usingEpicDownloader ||
        this.downloadingGameId !== gameId ||
        this.epicCompletions.has(gameId)
      )
        return;
      this.epicCompletions.add(gameId);
      try {
        // The adapter verified installed.json, prerequisites and executable before completion.
        await this.updateDownloadStatus(download, gameId, false);
        announceDownloadComplete(download, game);
        await publishDownloadCompleteNotification(game).catch((error) =>
          logger.error(
            "[DownloadManager] Failed to publish Epic completion",
            error
          )
        );
        await this.processNextQueuedDownload();
      } finally {
        this.epicCompletions.delete(gameId);
      }
      return;
    }
    const userPreferences = await db.get<string, UserPreferences | null>(
      levelKeys.userPreferences,
      { valueEncoding: "json" }
    );

    const shouldSeed = await this.updateDownloadStatus(
      download,
      gameId,
      userPreferences?.seedAfterDownloadComplete
    );
    announceDownloadComplete(download, game);
    void publishDownloadCompleteNotification(game).catch((error) =>
      logger.error("[DownloadManager] Failed to publish completion", error)
    );

    const isSwitchGame = game.shop === "switch1" || game.shop === "switch2";

    if (isSwitchGame && download.folderName) {
      const downloadedFullPath = path.join(
        download.downloadPath,
        download.folderName
      );
      const isZipArchive =
        fs.existsSync(downloadedFullPath) &&
        (downloadedFullPath.toLowerCase().endsWith(".zip") ||
          downloadedFullPath.toLowerCase().endsWith(".7z") ||
          downloadedFullPath.toLowerCase().endsWith(".rar"));

      if (isZipArchive) {
        download.automaticallyExtract = true;
        download.automaticallyDeleteArchiveFiles = true;
      }
    }

    // Calculate installer size in background
    if (download.folderName) {
      const installerPath = path.join(
        download.downloadPath,
        download.folderName
      );

      getDirectorySize(installerPath).then(async (installerSizeInBytes) => {
        const currentGame = await gamesSublevel.get(gameId);
        if (!currentGame) return;

        await updateGameRecord(gameId, {
          installerSizeInBytes,
        });
      });

      if (!download.agentPreparationId && !isSwitchGame && process.platform === "darwin") {
        void import("../../../crossover/fitgirl-installer-helpers")
          .then(({ autoFixFitGirlRepack }) => {
            autoFixFitGirlRepack(installerPath);
          })
          .catch(() => {});
      }
    }

    const syncSwitchLibraryAfterDownload = () => {
      void import("../../../nxnative/nx-scanner-service")
        .then(({ NxScannerService }) => NxScannerService.scanAndSyncToLibrary())
        .catch((error) => {
          logger.error(
            "[DownloadManager] Failed to scan Switch ROM after download",
            error
          );
        });
    };

    if (download.automaticallyExtract) {
      const shouldPauseSeedingForExtraction =
        shouldSeed && download.downloader === Downloader.Torrent;

      if (shouldPauseSeedingForExtraction) {
        await this.cancelDownload(gameId);

        void this.handleExtraction(download, game).finally(() => {
          if (isSwitchGame) syncSwitchLibraryAfterDownload();
          this.resumeSeeding(download).catch((error) => {
            logger.error(
              "[DownloadManager] Failed to resume seeding after extraction",
              error
            );
          });
        });
      } else {
        void this.handleExtraction(download, game).finally(() => {
          if (isSwitchGame) syncSwitchLibraryAfterDownload();
        });
      }
    } else if (isSwitchGame) {
      syncSwitchLibraryAfterDownload();
    } else if (!download.agentPreparationId) {
      const gameFilesManager = new GameFilesManager(game.shop, game.objectId);
      gameFilesManager.searchAndBindExecutable();
      void gameFilesManager.autoLinkClassicsDiscs();
    }

    await this.processNextQueuedDownload();
  }
}
