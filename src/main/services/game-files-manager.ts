import { sanitizeExtractedDirectoryTree, sanitizePathSegment } from "@main/helpers/sanitize-extracted-paths";
import { findGameExecutableInFolder } from "@main/helpers/find-game-executable";
import { isInstallerExecutableName } from "@main/helpers/find-game-installer";
import { getInstallerTargetDirectories, listFoldersChangedSince } from "@main/helpers/installer-target-directories";
import { downloadsSublevel, gamesSublevel } from "@main/level";
import fs from "node:fs";
import path from "node:path";
import { CrossOverDiscovery } from "./crossover/crossover-discovery";
import { extractArchive } from "./archive-extraction";
import { GameExecutables } from "./game-executables";
import { logger } from "./logger";
import { deleteArchiveFile } from "@main/events/library/delete-archive";
import { WindowManager } from "./window-manager";
import { GameFilesManagerLayer6 } from "./game-files-manager/gfm-layer-6";
import { INSTALLED_EXECUTABLE_MAX_DEPTH } from "./game-files-manager/gfm-shared";
export * from "./game-files-manager/gfm-shared";

export class GameFilesManager extends GameFilesManagerLayer6 {
  async searchAndBindInstalledExecutable(
    installerStartedAt: number,
    winePrefixPath: string | null
  ): Promise<boolean> {
    try {
      const download = await downloadsSublevel.get(this.gameKey);
      if (!download) return false;

      const executables = GameExecutables.getExecutablesForGame(this.objectId);

      const changedFolders = await listFoldersChangedSince(
        getInstallerTargetDirectories(download.downloadPath, winePrefixPath),
        installerStartedAt,
        [download.downloadPath]
      );

      // 1. Search changed target directories in Bottle / installation drives first
      if (executables && executables.length > 0 && changedFolders.length > 0) {
        const matches = await Promise.all(
          changedFolders.map((folderPath) =>
            findGameExecutableInFolder(
              folderPath,
              executables,
              "installation",
              INSTALLED_EXECUTABLE_MAX_DEPTH
            )
          )
        );
        const distinctMatches = [
          ...new Set(
            matches.filter(
              (match): match is string =>
                Boolean(match) && !isInstallerExecutableName(match!)
            )
          ),
        ];

        if (distinctMatches.length === 1) {
          const bound = await this.bindExecutable(distinctMatches[0], {
            overwrite: true,
          });
          if (bound) {
            await this.cleanupInstallerAfterBind(distinctMatches[0]);
            return true;
          }
        } else if (distinctMatches.length > 1) {
          logger.warn(
            `[GameFilesManager] Multiple installed copies match ${this.objectId}, binding most recent: ${distinctMatches[0]}`
          );
          const bound = await this.bindExecutable(distinctMatches[0], {
            overwrite: true,
          });
          if (bound) {
            await this.cleanupInstallerAfterBind(distinctMatches[0]);
            return true;
          }
        }
      }

      // 2. Fallback: scan changed folders for any primary game executable (ignoring setup/unins/redist)
      if (changedFolders.length > 0) {
        for (const folderPath of changedFolders) {
          const found = await CrossOverDiscovery.findExecutablesInDir(
            folderPath,
            0,
            INSTALLED_EXECUTABLE_MAX_DEPTH
          );
          if (found.length > 0) {
            const primary = CrossOverDiscovery.pickPrimaryExecutable(
              path.basename(folderPath),
              found
            );
            if (primary && !isInstallerExecutableName(primary)) {
              const bound = await this.bindExecutable(primary, {
                overwrite: true,
              });
              if (bound) {
                await this.cleanupInstallerAfterBind(primary);
                return true;
              }
            }
          }
        }
      }

      // 3. Final fallback: check if the game was extracted in-place without an installer
      if (await this.searchAndBindExecutable()) return true;

      return false;
    } catch (err) {
      logger.error(
        `[GameFilesManager] Error searching for installed executable: ${this.objectId}`,
        err
      );
      return false;
    }
  }

  async extractDownloadedFile() {
    const [download, game] = await Promise.all([
      downloadsSublevel.get(this.gameKey),
      gamesSublevel.get(this.gameKey),
    ]);

    if (!download || !game) return false;

    if (!download.folderName) {
      await this.failMissingExtractionSource();
      return false;
    }

    const filePath = path.join(download.downloadPath, download.folderName);
    const archivePath = path.parse(download.folderName);
    // Sanitize brackets/symbols/diacritics so Wine, ISDone.dll and Unarc.dll never fail on them
    const extractedFolderName = path.join(
      archivePath.dir,
      sanitizePathSegment(archivePath.name)
    );
    const extractionPath = path.join(
      download.downloadPath,
      extractedFolderName
    );

    // An in-place run Hydra started may have consumed the archive already.
    // hatchzip then finishes what is left of it, or reports it done, so a
    // retry after a failed nested archive goes on from there.
    const resume = download.inPlaceArchives?.includes(filePath) ?? false;

    if (!resume && !fs.existsSync(filePath)) {
      await this.failMissingExtractionSource(filePath);
      return false;
    }

    this.updateExtractionProgress(0, true);

    try {
      const shouldDelete = await this.shouldDeleteArchives(download);
      const result = await extractArchive(
        this.extractors,
        {
          filePath,
          outputPath: extractionPath,
          inPlace: shouldDelete,
          resume,
          recordInPlaceStart: () => this.recordInPlaceStart(filePath),
          forgetInPlaceStart: () => this.forgetInPlaceStart(filePath),
        },
        this.handleProgress
      );

      if (result.success) {
        const extractedNestedArchives = await this.extractFilesInDirectory(
          extractionPath,
          filePath
        );

        if (!extractedNestedArchives) {
          return false;
        }

        await sanitizeExtractedDirectoryTree(extractionPath, {
          sanitizeRootName: false,
        }).catch((error) =>
          logger.warn("[GameFilesManager] Path sanitization failed", error)
        );

        if (fs.existsSync(extractionPath)) {
          if (shouldDelete) {
            // Clears the installer size too when the archive went in place.
            await deleteArchiveFile(filePath);
          } else if (fs.existsSync(filePath)) {
            WindowManager.sendToAppWindows("on-archive-deletion-prompt", [
              filePath,
            ]);
          }
        }

        await downloadsSublevel.put(this.gameKey, {
          ...download,
          folderName: extractedFolderName,
          sourceArchiveName: download.folderName,
          inPlaceArchives: undefined,
        });

        await this.setExtractionComplete();
      } else {
        await this.setExtractionFailedState(
          new Error("7zip returned unsuccessful extraction"),
          filePath
        );
        return false;
      }
    } catch (err) {
      await this.setExtractionFailedState(err, filePath);
      return false;
    }

    return true;
  }
}
