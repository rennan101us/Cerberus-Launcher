import { findGameExecutableInFolder } from "@main/helpers/find-game-executable";
import { findDownloadInstaller, isInstallerExecutableName } from "@main/helpers/find-game-installer";
import { updateGameExecutablePath } from "@main/helpers/update-executable-path";
import { downloadsSublevel, gamesSublevel } from "@main/level";
import { getNextClassicsDiscLabel } from "@shared";
import type { ClassicsDisc, EmulatorSystem, Game, RetroArchPlatform } from "@types";
import fs from "node:fs";
import path from "node:path";
import * as emulators from "../emulators";
import * as retroarch from "../retroarch";
import { GameExecutables } from "../game-executables";
import { logger } from "../logger";
import { platformToRetroArchPlatform, platformToSystem } from "@main/helpers";
import { WindowManager } from "../window-manager";
import { updateGameRecord } from "../game-record-updater";
import { GameFilesManagerLayer3 } from "./gfm-layer-3";

export class GameFilesManagerLayer4 extends GameFilesManagerLayer3 {
  async searchAndBindExecutable(): Promise<boolean> {
    try {
      const [download, game] = await Promise.all([
        downloadsSublevel.get(this.gameKey),
        gamesSublevel.get(this.gameKey),
      ]);

      if (!download || !game) return false;
      if (game.executablePath) {
        if (!isInstallerExecutableName(game.executablePath)) {
          return true;
        }
        // Clear mistakenly bound installer executable
        await updateGameRecord(this.gameKey, (current) =>
          updateGameExecutablePath(current, null)
        );
      }

      // If the download folder contains an installer (setup.exe / install.exe),
      // do not prematurely bind any executable from the staging folder.
      const installerInDownload = await findDownloadInstaller(download).catch(
        () => null
      );
      if (installerInDownload) {
        return false;
      }

      const executables = GameExecutables.getExecutablesForGame(this.objectId);

      if (!executables || executables.length === 0) {
        return false;
      }

      if (!download.folderName) {
        return false;
      }

      const gameFolderPath = path.join(
        download.downloadPath,
        download.folderName
      );

      if (!fs.existsSync(gameFolderPath)) {
        return false;
      }

      const foundExePath = await findGameExecutableInFolder(
        gameFolderPath,
        executables
      );

      if (!foundExePath || isInstallerExecutableName(foundExePath)) {
        return false;
      }

      return await this.bindExecutable(foundExePath);
    } catch (err) {
      logger.error(
        `[GameFilesManager] Error searching for executable: ${this.objectId}`,
        err
      );
      return false;
    }
  }

  protected async persistLinkedDiscs(
    game: Game,
    discs: ClassicsDisc[],
    added: number,
    kindLabel: string
  ): Promise<void> {
    if (added === 0) return;

    await gamesSublevel.put(this.gameKey, {
      ...game,
      discs,
      selectedDiscPath:
        game.selectedDiscPath === undefined
          ? ((discs.find((disc) => !disc.recompilationSlug) ?? discs[0])
              ?.path ?? null)
          : game.selectedDiscPath,
    });

    WindowManager.sendToAppWindows("on-library-batch-complete");

    logger.info(
      `[GameFilesManager] Auto-linked ${added} ${kindLabel} for ${this.objectId}`
    );
  }

  protected async linkRetroArchRoms(
    game: Game,
    gameFolderPath: string,
    platform: RetroArchPlatform
  ): Promise<void> {
    const files = await retroarch.scanRetroArchFolder({
      path: gameFolderPath,
      scanSubfolders: true,
    });

    const roms = [...(game.discs ?? [])];
    let linked = 0;

    for (const entry of files) {
      if (entry.platform !== platform) continue;
      if (roms.some((disc) => disc.path === entry.primaryPath)) continue;

      roms.push({
        path: entry.primaryPath,
        label: getNextClassicsDiscLabel(roms),
        fileName: path.basename(entry.primaryPath),
        sku: null,
      });
      linked += 1;
    }

    await this.persistLinkedDiscs(game, roms, linked, "ROM(s)");

    if (linked > 0) {
      await retroarch.refreshRetroArchLibraryStats();
    }
  }

  protected async collectClassicsRomPaths(
    targetPath: string,
    system: EmulatorSystem
  ): Promise<string[]> {
    const stats = await fs.promises.stat(targetPath);

    if (stats.isFile()) {
      const extension = path.extname(targetPath).toLowerCase();
      return emulators.KNOWN_BINARIES[system].romExtensions.includes(extension)
        ? [targetPath]
        : [];
    }

    const { games: scanned } = await emulators.scanRomFolder(
      targetPath,
      emulators.KNOWN_BINARIES[system],
      true
    );

    return scanned.map((entry) => entry.primaryPath);
  }

  protected async linkClassicsDiscsFromScan(
    game: Game,
    gameFolderPath: string,
    system: EmulatorSystem
  ): Promise<void> {
    const romPaths = await this.collectClassicsRomPaths(gameFolderPath, system);

    const discs = [...(game.discs ?? [])];
    const newPaths = romPaths.filter(
      (romPath) => !discs.some((disc) => disc.path === romPath)
    );
    const scannedDiscs: ClassicsDisc[] = [];
    for (const romPath of newPaths) {
      scannedDiscs.push({
        path: romPath,
        label: "",
        fileName: path.basename(romPath),
        sku: await emulators.extractDiscSku(romPath, system),
      });
    }
    const newDiscs = await emulators.attachDiscRegions(scannedDiscs, system);

    for (const disc of newDiscs) {
      discs.push({ ...disc, label: getNextClassicsDiscLabel(discs) });
    }

    await this.persistLinkedDiscs(game, discs, newDiscs.length, "disc(s)");
  }

  async autoLinkClassicsDiscs(): Promise<void> {
    try {
      const [download, game] = await Promise.all([
        downloadsSublevel.get(this.gameKey),
        gamesSublevel.get(this.gameKey),
      ]);

      if (!download || game?.shop !== "launchbox") return;
      if (!download.folderName) return;

      const retroArchPlatform = platformToRetroArchPlatform(game.platform);
      const system = platformToSystem(game.platform);
      if (!retroArchPlatform && !system) return;

      const gameFolderPath = path.join(
        download.downloadPath,
        download.folderName
      );

      if (!fs.existsSync(gameFolderPath)) return;

      if (retroArchPlatform) {
        await this.linkRetroArchRoms(game, gameFolderPath, retroArchPlatform);
        return;
      }

      if (system) {
        await this.linkClassicsDiscsFromScan(game, gameFolderPath, system);
      }
    } catch (err) {
      logger.error(
        `[GameFilesManager] Error auto-linking classics discs: ${this.objectId}`,
        err
      );
    }
  }
}
