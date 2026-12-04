import { registerEvent } from "../register-event";
import { GameShop } from "@types";
import fs from "node:fs";
import path from "node:path";
import { DownloadManager, GameFilesManager, logger } from "@main/services";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { Downloader, FILE_EXTENSIONS_TO_EXTRACT } from "@shared";

import {
  releaseDownloadExtraction,
  reserveDownloadExtraction,
} from "@main/services/download/download-extraction-lock";

export const extractGameDownloadForGame = async (
  shop: GameShop,
  objectId: string,
  waitForResult = false,
  expectedDownloadTimestamp?: number
): Promise<boolean> => {
  const gameKey = levelKeys.game(shop, objectId);

  const [download, game] = await Promise.all([
    downloadsSublevel.get(gameKey),
    gamesSublevel.get(gameKey),
  ]);

  if (expectedDownloadTimestamp !== undefined &&
      (download?.timestamp !== expectedDownloadTimestamp || download.extracting)) return false;

  if (!download || !game) {
    const gameFilesManager = new GameFilesManager(shop, objectId);
    await gameFilesManager.failExtraction(
      new Error(
        "Could not start extraction because download metadata is missing"
      )
    );
    return false;
  }

  if (!reserveDownloadExtraction(gameKey)) return !waitForResult;

  try {
    await downloadsSublevel.put(gameKey, { ...download, extracting: true });
  } catch (error) {
    releaseDownloadExtraction(gameKey);
    throw error;
  }

  const gameFilesManager = new GameFilesManager(shop, objectId);
  const targetFolderName = download.folderName;

  if (!targetFolderName) {
    releaseDownloadExtraction(gameKey);
    await gameFilesManager.failMissingExtractionSource();
    return false;
  }

  const runExtraction = async () => {
    try {
      if (
        FILE_EXTENSIONS_TO_EXTRACT.some((ext) =>
          targetFolderName.toLowerCase().endsWith(ext)
        )
      ) {
        return await gameFilesManager.extractDownloadedFile();
      }

      const targetPath = path.join(download.downloadPath, targetFolderName);
      if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
        await gameFilesManager.handleUnsupportedExtraction(targetPath, { notify: true });
        return false;
      }

      if (!(await gameFilesManager.extractFilesInDirectory(targetPath))) return false;
      await gameFilesManager.setExtractionComplete(false);
      return true;
    } catch (error) {
      await gameFilesManager.failExtraction(error).catch(() => {
        // Fail state persistence is already logged by GameFilesManager.
      });
      return false;
    } finally {
      releaseDownloadExtraction(gameKey);
    }
  };

  const shouldPauseSeedingForExtraction =
    download.downloader === Downloader.Torrent &&
    download.shouldSeed &&
    download.status === "seeding";

  if (shouldPauseSeedingForExtraction) {
    await DownloadManager.pauseSeeding(gameKey).catch((error) => {
      logger.error(
        "[extractGameDownload] Failed to pause seeding before extraction",
        error
      );
    });
  }

  const extraction = runExtraction().finally(() => {
    if (shouldPauseSeedingForExtraction) {
      void DownloadManager.resumeSeeding(download).catch((error) => {
        logger.error(
          "[extractGameDownload] Failed to resume seeding after extraction",
          error
        );
      });
    }
  });

  return waitForResult ? extraction : true;
};

registerEvent("extractGameDownload", async (_event, shop: GameShop, objectId: string) =>
  extractGameDownloadForGame(shop, objectId)
);
