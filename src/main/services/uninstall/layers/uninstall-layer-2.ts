import fs from "node:fs";
import path from "node:path";
import type { GameShop, GameUninstallPreview } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "@main/services/crossover/crossover-detector";
import { NxPathsService } from "@main/services/nxnative/nx-paths";
import { NxRuntimeConfigService } from "@main/services/nxnative/nx-runtime-config-service";
import { GameUninstallServiceLayer1 } from "./uninstall-layer-1";
import { findUninstallerInDirectory, parseWineRegistryUninstallString, mapWineWindowsPathToPosix, computePathsSizeBytes, buildSwitchUninstallPreview } from "./uninstall-shared";

export class GameUninstallServiceLayer2 extends GameUninstallServiceLayer1 {
  public static async getUninstallPreview(
    shop: GameShop,
    objectId: string
  ): Promise<GameUninstallPreview> {
    const gameKey = levelKeys.game(shop, objectId);
    const game = await gamesSublevel.get(gameKey).catch(() => null);

    if (!game) {
      return {
        kind: "generic",
        canUninstall: false,
        installPath: null,
        installSizeBytes: 0,
        uninstallerPath: null,
        uninstallerSource: null,
        savePaths: [],
        saveSizeBytes: 0,
        stagingPaths: [],
        stagingSizeBytes: 0,
        bottleName: null,
      };
    }

    if (shop === "switch1" || shop === "switch2") {
      const [stagingDir, appSupportDir] = await Promise.all([
        NxPathsService.getStagingDirectory(),
        NxPathsService.getAppSupportDirectory(),
      ]);

      return buildSwitchUninstallPreview({
        titleId: game.switchTitleId || objectId,
        title: game.title,
        appPath: game.switchPortedAppPath || game.executablePath || null,
        stagingDir,
        canonicalDataDir:
          NxRuntimeConfigService.getCanonicalMacNxNativeDataDir(),
        appSupportDir,
        cachesDir: NxPathsService.getCachesDirectory(),
      });
    }

    const isRedWine =
      process.platform === "darwin" &&
      (Boolean(game.macOSCompatibility) ||
        Boolean(game.winePrefixPath) ||
        (game.executablePath?.toLowerCase().endsWith(".exe") ?? false) ||
        shop === "custom" ||
        shop === "steam" ||
        shop === "epic");

    const bottleName = isRedWine
      ? game.macOSCompatibility?.bottleName || DEFAULT_BOTTLE_NAME
      : null;

    let bottleDir: string | null = null;
    if (bottleName) {
      const bottlesDir = await CrossOverDetector.getBottlesDirectory().catch(
        () => null
      );
      bottleDir = bottlesDir ? path.join(bottlesDir, bottleName) : null;
    }

    const otherExecutablePaths: string[] = [];
    try {
      for await (const [otherKey, other] of gamesSublevel.iterator()) {
        if (otherKey === levelKeys.game(shop, objectId)) continue;
        if (other?.isDeleted) continue;
        if (other?.executablePath) {
          otherExecutablePaths.push(other.executablePath);
        }
      }
    } catch {
      // non-fatal
    }

    const installPath = this.resolveWindowsInstallDir(
      game.executablePath,
      otherExecutablePaths
    );

    // Only look inside this game's own folder (shallow) and never run more
    // than one uninstaller.
    let uninstallerPath = installPath
      ? findUninstallerInDirectory(installPath, 1)
      : null;
    let uninstallerSource: "directory" | "registry" | null = uninstallerPath
      ? "directory"
      : null;

    if (!uninstallerPath && bottleDir && fs.existsSync(bottleDir)) {
      const systemRegPath = path.join(bottleDir, "system.reg");
      if (fs.existsSync(systemRegPath)) {
        try {
          const regContent = await fs.promises.readFile(systemRegPath, "utf8");
          const regWinExe = parseWineRegistryUninstallString(
            regContent,
            game.title,
            installPath
          );
          if (regWinExe) {
            const posixExe = mapWineWindowsPathToPosix(regWinExe, bottleDir);
            if (posixExe && fs.existsSync(posixExe)) {
              uninstallerPath = posixExe;
              uninstallerSource = "registry";
            }
          }
        } catch {
          // ignore reg read errors
        }
      }
    }

    const savePaths = await this.findWindowsSavePaths(
      game,
      game.winePrefixPath || bottleDir
    );

    const [installSizeBytes, saveSizeBytes] = await Promise.all([
      installPath ? computePathsSizeBytes([installPath]) : Promise.resolve(0),
      computePathsSizeBytes(savePaths),
    ]);

    return {
      kind: isRedWine ? "windows-red-wine" : "generic",
      canUninstall: Boolean(installPath || uninstallerPath),
      installPath,
      installSizeBytes,
      uninstallerPath,
      uninstallerSource,
      savePaths,
      saveSizeBytes,
      stagingPaths: [],
      stagingSizeBytes: 0,
      bottleName,
    };
  }
}
