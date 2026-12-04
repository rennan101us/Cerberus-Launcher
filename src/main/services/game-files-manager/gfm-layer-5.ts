import { getDirectorySize } from "@main/events/helpers/get-directory-size";
import { findDownloadInstaller } from "@main/helpers/find-game-installer";
import { downloadsSublevel, gamesSublevel } from "@main/level";
import fs from "node:fs";
import path from "node:path";
import { extractArchive } from "../archive-extraction";
import { logger } from "../logger";
import { deleteArchiveFile } from "@main/events/library/delete-archive";
import { publishExtractionCompleteNotification } from "../notifications";
import { WindowManager } from "../window-manager";
import { updateGameRecord } from "../game-record-updater";
import { isPs4PkgPath } from "../ps4-pkg";
import { GameFilesManagerLayer4 } from "./gfm-layer-4";
import { MAX_ARCHIVE_EXTRACTION_PASSES } from "./gfm-shared";

export class GameFilesManagerLayer5 extends GameFilesManagerLayer4 {
  async setExtractionComplete(publishNotification = true) {
    if (!(await this.extractPs4Pkgs())) return;

    const extractedDownload = await downloadsSublevel.get(this.gameKey);

    if (!extractedDownload) return;

    await this.searchAndBindExecutable();
    const hasInstaller =
      (await findDownloadInstaller(extractedDownload)) !== null;

    const [download, game] = await Promise.all([
      downloadsSublevel.get(this.gameKey),
      gamesSublevel.get(this.gameKey),
    ]);

    if (!download) return;

    await downloadsSublevel.put(this.gameKey, {
      ...download,
      extracting: false,
      hasInstaller,
    });
    WindowManager.sendDownloadsUpdated();

    // Calculate and store the installed size
    if (game && download.folderName) {
      const gamePath = path.join(download.downloadPath, download.folderName);
      const installedSizeInBytes = await getDirectorySize(gamePath);

      await updateGameRecord(this.gameKey, { installedSizeInBytes });
    }

    WindowManager.sendToAppWindows(
      "on-extraction-complete",
      this.shop,
      this.objectId
    );

    if (publishNotification && game) {
      publishExtractionCompleteNotification(game);
    }

    this.lastProgressUpdateTime = 0;
    this.lastProgressUpdateValue = 0;

    await this.autoLinkClassicsDiscs();
  }

  async handleUnsupportedExtraction(
    filePath: string,
    { notify }: { notify: boolean }
  ) {
    if (isPs4PkgPath(filePath) && (await this.isPs4Game())) {
      await this.setExtractionComplete(notify);
      return;
    }

    const format = path.extname(filePath).toLowerCase();

    await this.searchAndBindExecutable();

    if (notify) {
      await this.setExtractionFailedState(
        new Error(`Unsupported extraction format "${format}" for ${filePath}`),
        filePath,
        format ? { reason: "unsupported-format", format } : null
      );
    } else {
      logger.info(
        `[GameFilesManager] Skipped extracting unsupported file ${filePath}`
      );
      await this.resetExtractingState();
    }

    await this.autoLinkClassicsDiscs();
  }

  protected async recordInPlaceStart(archivePath: string) {
    const download = await downloadsSublevel.get(this.gameKey);

    if (!download) {
      throw new Error(`No download to record extracting ${archivePath} for`);
    }

    if (download.inPlaceArchives?.includes(archivePath)) return;

    await downloadsSublevel.put(this.gameKey, {
      ...download,
      inPlaceArchives: [...(download.inPlaceArchives ?? []), archivePath],
    });
  }

  protected async forgetInPlaceStart(archivePath: string) {
    const download = await downloadsSublevel.get(this.gameKey);

    if (!download?.inPlaceArchives?.includes(archivePath)) return;

    const inPlaceArchives = download.inPlaceArchives.filter(
      (startedArchive) => startedArchive !== archivePath
    );

    await downloadsSublevel.put(this.gameKey, {
      ...download,
      inPlaceArchives: inPlaceArchives.length > 0 ? inPlaceArchives : undefined,
    });
  }

  protected async clearInPlaceArchives() {
    const download = await downloadsSublevel.get(this.gameKey);

    if (!download?.inPlaceArchives) return;

    await downloadsSublevel.put(this.gameKey, {
      ...download,
      inPlaceArchives: undefined,
    });
  }

  protected async extractArchivePass(
    directoryPath: string,
    filesToExtract: string[],
    pass: number,
    extractedFiles: Set<string>,
    inPlace: boolean,
    startedInPlace: Set<string>
  ): Promise<boolean> {
    let completedFiles = 0;
    for (const file of filesToExtract) {
      const filePath = path.join(directoryPath, file);
      try {
        const result = await extractArchive(
          this.extractors,
          {
            filePath,
            outputPath: path.dirname(filePath),
            inPlace,
            resume: startedInPlace.has(filePath),
            recordInPlaceStart: () => this.recordInPlaceStart(filePath),
            forgetInPlaceStart: () => this.forgetInPlaceStart(filePath),
          },
          (progress) => {
            const passProgress =
              (completedFiles + progress.percent / 100) / filesToExtract.length;
            this.updateExtractionProgress(
              (pass + passProgress) / MAX_ARCHIVE_EXTRACTION_PASSES
            );
          }
        );

        if (!result.success) {
          await this.setExtractionFailedState(
            new Error(`7zip returned unsuccessful extraction for ${file}`),
            filePath
          );
          return false;
        }
        completedFiles++;
        extractedFiles.add(file);
        this.updateExtractionProgress(
          (pass + completedFiles / filesToExtract.length) /
            MAX_ARCHIVE_EXTRACTION_PASSES,
          true
        );
      } catch (error) {
        await this.setExtractionFailedState(error, filePath);
        return false;
      }
    }
    return true;
  }

  protected async finishArchiveExtraction(
    directoryPath: string,
    outerArchivePath: string | undefined,
    compressedFiles: Set<string>,
    extractedFiles: Set<string>
  ): Promise<void> {
    if (extractedFiles.size === 0) return;
    this.updateExtractionProgress(1, true);

    // The caller applies the user's retention preference to the outer archive.
    if (outerArchivePath) return;

    const archivePaths = [...compressedFiles]
      .map((file) => path.join(directoryPath, file))
      .filter((archivePath) => fs.existsSync(archivePath));

    if (archivePaths.length > 0) {
      const shouldDelete = await this.shouldDeleteArchives(
        await downloadsSublevel.get(this.gameKey)
      );

      if (shouldDelete) {
        for (const archivePath of archivePaths) {
          await deleteArchiveFile(archivePath);
        }
      } else {
        WindowManager.sendToAppWindows(
          "on-archive-deletion-prompt",
          archivePaths
        );
      }
    }
  }
}
