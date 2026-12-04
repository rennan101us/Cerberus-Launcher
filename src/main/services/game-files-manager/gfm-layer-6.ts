import { getDirectorySize } from "@main/events/helpers/get-directory-size";
import { findSourceArchiveFile, getDownloadFolderPath } from "@main/helpers/find-game-installer";
import { downloadsSublevel } from "@main/level";
import { Downloader, FILE_EXTENSIONS_TO_EXTRACT } from "@shared";
import fs from "node:fs";
import path from "node:path";
import { getPathType } from "../extraction-path";
import { listArchiveFiles } from "../archive-entry";
import { logger } from "../logger";
import { deleteArchiveFile } from "@main/events/library/delete-archive";
import { WindowManager } from "../window-manager";
import { updateGameRecord } from "../game-record-updater";
import { GameFilesManagerLayer5 } from "./gfm-layer-5";
import { MAX_ARCHIVE_EXTRACTION_PASSES } from "./gfm-shared";

export class GameFilesManagerLayer6 extends GameFilesManagerLayer5 {
  async extractFilesInDirectory(
    directoryPath: string,
    outerArchivePath?: string
  ): Promise<boolean> {
    let pathType: Awaited<ReturnType<typeof getPathType>>;
    try {
      pathType = await getPathType(directoryPath);
    } catch (error) {
      await this.setExtractionFailedState(error, directoryPath);
      return false;
    }

    if (pathType === "missing") {
      await this.failMissingExtractionSource(directoryPath);
      return false;
    }

    if (pathType !== "directory") {
      await this.setExtractionFailedState(
        new Error(
          `Expected extraction directory but got "${pathType}" for ${directoryPath}`
        ),
        directoryPath
      );
      return false;
    }

    const compressedFiles = new Set<string>();
    const extractedFiles = new Set<string>();
    const download = await downloadsSublevel.get(this.gameKey);
    // Only multi-part hoster downloads, which need the feature to start, number their first volume part01.
    const firstRarVolume = download?.parts ? /part0*1\.rar$/i : /part1\.rar$/i;
    // Archives nested in an outer one are kept, so only top-level downloads
    // that will be deleted anyway are consumed while extracting.
    const inPlace =
      !outerArchivePath && (await this.shouldDeleteArchives(download));
    const startedInPlace = new Set(download?.inPlaceArchives ?? []);
    // An archive consumed in place is no longer listed, but a run that
    // stopped before cleaning up still has links and progress files to finish.
    const unlistedInPlace = [...startedInPlace]
      .map((archivePath) => path.basename(archivePath))
      .filter((file) => startedInPlace.has(path.join(directoryPath, file)));

    // Only process archives at the extraction root. Archives in game subfolders
    // may be runtime assets and must remain intact.
    for (let pass = 0; pass < MAX_ARCHIVE_EXTRACTION_PASSES; pass++) {
      let archives: string[];
      try {
        archives = await listArchiveFiles(
          directoryPath,
          FILE_EXTENSIONS_TO_EXTRACT
        );
      } catch (error) {
        await this.setExtractionFailedState(error, directoryPath);
        return false;
      }

      archives = [...new Set([...archives, ...unlistedInPlace])];
      archives.forEach((file) => compressedFiles.add(file));
      const filesToExtract = archives.filter(
        (file) =>
          !extractedFiles.has(file) &&
          (firstRarVolume.test(file) || !/part\d+\.rar$/i.test(file))
      );

      if (filesToExtract.length === 0) continue;

      if (pass === 0) this.updateExtractionProgress(0, true);

      if (
        !(await this.extractArchivePass(
          directoryPath,
          filesToExtract,
          pass,
          extractedFiles,
          inPlace,
          startedInPlace
        ))
      ) {
        return false;
      }
    }

    await this.finishArchiveExtraction(
      directoryPath,
      outerArchivePath,
      compressedFiles,
      extractedFiles
    );

    // With an outer archive, the caller clears them once that is done too.
    if (!outerArchivePath) await this.clearInPlaceArchives();

    return true;
  }

  protected async cleanupInstallerAfterBind(
    boundExecutablePath: string
  ): Promise<void> {
    try {
      const download = await downloadsSublevel.get(this.gameKey);
      if (!download) return;

      const downloadFolderPath = await getDownloadFolderPath(download);
      if (!downloadFolderPath) return;

      const resolvedDownloadDir = path.resolve(downloadFolderPath);
      const resolvedExe = path.resolve(boundExecutablePath);
      const rel = path.relative(resolvedDownloadDir, resolvedExe);
      const isInsideDownloadFolder =
        rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));

      if (isInsideDownloadFolder) {
        // The bound executable runs directly from the download folder (portable game); keep it!
        return;
      }

      const isActivelySeedingTorrent =
        download.downloader === Downloader.Torrent &&
        download.shouldSeed &&
        download.status === "seeding";

      if (!isActivelySeedingTorrent && fs.existsSync(resolvedDownloadDir)) {
        await fs.promises
          .rm(resolvedDownloadDir, { recursive: true, force: true })
          .catch((err) => {
            logger.warn(
              `[GameFilesManager] Could not remove installer folder ${resolvedDownloadDir}`,
              err
            );
          });
        logger.info(
          `[GameFilesManager] Automatically deleted installer folder after installation: ${resolvedDownloadDir}`
        );
      }

      const sourceArchive = await findSourceArchiveFile(download).catch(
        () => null
      );
      if (sourceArchive && !isActivelySeedingTorrent) {
        await deleteArchiveFile(sourceArchive).catch(() => {});
      }

      const installedDir = path.dirname(resolvedExe);
      const installedSizeInBytes = fs.existsSync(installedDir)
        ? await getDirectorySize(installedDir).catch(() => null)
        : null;

      await downloadsSublevel.put(this.gameKey, {
        ...download,
        hasInstaller: false,
        installerRunning: false,
        installerPath: undefined,
      });

      await updateGameRecord(this.gameKey, {
        installerSizeInBytes: null,
        ...(installedSizeInBytes !== null ? { installedSizeInBytes } : {}),
      });

      WindowManager.sendDownloadsUpdated();
      WindowManager.sendToAppWindows("on-library-batch-complete");
    } catch (error) {
      logger.warn(
        `[GameFilesManager] Post-install cleanup warning for ${this.objectId}`,
        error
      );
    }
  }
}
