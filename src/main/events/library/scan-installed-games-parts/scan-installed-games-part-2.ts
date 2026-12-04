import path from "node:path";
import fs from "node:fs";
import { getDownloadsPath } from "../../helpers/get-downloads-path";
import { type KnownGameExecutable } from "@main/helpers/game-executable-ranking";
import { WINDOWS_GAME_DIRECTORIES } from "@main/helpers/installer-target-directories";
import { logger } from "@main/services";
import { resolveSteamLaunchExecutables } from "@main/services/steam-integration/steam-app-info-core";
import { getInstalledSteamApps, loadSteamAppInfo } from "@main/services/steam-integration/steam-launch-executables";
import { CrossOverDetector } from "@main/services/crossover";
import { isWithin, scanDirectory } from "./scan-installed-games-part-1";
import type { CancelSignal, ScannedDirectory } from "./scan-installed-games-part-1";

export const getDarwinWineScanDirectories = async (): Promise<string[]> => {
  if (process.platform !== "darwin") return [];

  const scanDirs: string[] = [];
  try {
    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const bottles = await CrossOverDetector.listBottles(bottlesDir);

    const relativeGameDirs = [
      path.join("drive_c", "Games"),
      path.join("drive_c", "GOG Games"),
      path.join("drive_c", "Program Files (x86)", "DODI-Repacks"),
      path.join("drive_c", "Program Files", "DODI-Repacks"),
      path.join(
        "drive_c",
        "Program Files (x86)",
        "Steam",
        "steamapps",
        "common"
      ),
      path.join("drive_c", "Program Files", "Steam", "steamapps", "common"),
    ];

    const systemSkip = new Set([
      "windows",
      "common files",
      "internet explorer",
      "windows media player",
      "windows nt",
      "windowspowershell",
      "microsoft.net",
      "microsoft",
      "powershell",
      "nvidia corporation",
      "intel",
    ]);

    for (const bottle of bottles) {
      const bottlePath = path.join(bottlesDir, bottle);

      // Known standard folders
      for (const relDir of relativeGameDirs) {
        const fullDir = path.join(bottlePath, relDir);
        if (fs.existsSync(fullDir)) {
          scanDirs.push(fullDir);
        }
      }

      // Check top-level subfolders of Program Files and Program Files (x86)
      for (const pf of ["Program Files", "Program Files (x86)"]) {
        const pfDir = path.join(bottlePath, "drive_c", pf);
        if (fs.existsSync(pfDir)) {
          const entries = await fs.promises
            .readdir(pfDir, { withFileTypes: true })
            .catch(() => [] as fs.Dirent[]);
          for (const entry of entries) {
            if (
              entry.isDirectory() &&
              !systemSkip.has(entry.name.toLowerCase())
            ) {
              const gameFolder = path.join(pfDir, entry.name);
              scanDirs.push(gameFolder);
            }
          }
        }
      }

      // External drives in dosdevices (e.g. dosdevices/d: -> /Volumes/Nintendo)
      const dosdevicesDir = path.join(bottlePath, "dosdevices");
      if (fs.existsSync(dosdevicesDir)) {
        const devEntries = await fs.promises
          .readdir(dosdevicesDir)
          .catch(() => [] as string[]);
        for (const dev of devEntries) {
          if (dev.startsWith("c") || dev.startsWith("z") || dev.includes("::"))
            continue;
          const devPath = path.join(dosdevicesDir, dev);
          try {
            const real = await fs.promises.realpath(devPath);
            for (const sub of [
              "Games",
              "GOG Games",
              "Steam/steamapps/common",
            ]) {
              const extTarget = path.join(real, sub);
              if (fs.existsSync(extTarget)) {
                scanDirs.push(extTarget);
              }
            }
          } catch {
            // ignore
          }
        }
      }
    }
  } catch (error) {
    logger.warn(
      "[ScanInstalledGames] Error finding Red Wine scan directories",
      error
    );
  }

  return [...new Set(scanDirs)];
};

export const getDefaultScanDirectories = async (
  steamFallbackDirectories: string[]
) => {
  const downloadsPath = await getDownloadsPath().catch((err) => {
    logger.error(
      "[ScanInstalledGames] Failed to read the downloads path:",
      err
    );
    return null;
  });

  const darwinScanDirs =
    process.platform === "darwin" ? await getDarwinWineScanDirectories() : [];

  return [
    ...(process.platform === "win32" ? WINDOWS_GAME_DIRECTORIES : []),
    ...darwinScanDirs,
    ...steamFallbackDirectories,
    ...(downloadsPath ? [downloadsPath] : []),
  ];
};

export interface InstalledSteamGames {
  executables: Map<string, string>;
  unresolvedDirectories: string[];
}

export const findInstalledSteamGames = async (): Promise<InstalledSteamGames> => {
  try {
    const installedApps = await getInstalledSteamApps();
    if (installedApps.length === 0) {
      return { executables: new Map(), unresolvedDirectories: [] };
    }

    const appInfos = await loadSteamAppInfo(
      installedApps.map((app) => app.appId)
    );
    const gameApps = installedApps.filter((app) => {
      const type = appInfos.get(app.appId)?.type;
      return type === undefined || type === "game";
    });
    const resolved = await resolveSteamLaunchExecutables(
      appInfos,
      new Map(gameApps.map((app) => [app.appId, app.installDirectory]))
    );
    const unresolvedDirectories = gameApps
      .filter((app) => !resolved.has(app.appId))
      .map((app) => app.installDirectory);

    logger.info(
      `[ScanInstalledGames] Resolved ${resolved.size} of ${gameApps.length} installed Steam games from Steam's app info`
    );

    return {
      executables: new Map(
        [...resolved].map(([appId, executable]) => [
          appId,
          executable.executablePath,
        ])
      ),
      unresolvedDirectories,
    };
  } catch (err) {
    logger.error(
      "[ScanInstalledGames] Failed to read installed Steam games:",
      err
    );
    return { executables: new Map(), unresolvedDirectories: [] };
  }
};

export const resolveScanRoots = async (directories: string[]) => {
  const resolved: string[] = [];

  for (const directory of directories) {
    const resolvedDirectory = await fs.promises
      .realpath(directory)
      .catch(() => null);

    if (resolvedDirectory && !resolved.includes(resolvedDirectory)) {
      resolved.push(resolvedDirectory);
    }
  }

  return resolved.filter(
    (directory) => !resolved.some((other) => isWithin(directory, other))
  );
};

export const scanDirectories = async (
  directories: string[],
  catalogFileNames: Set<string>,
  signal: CancelSignal
): Promise<ScannedDirectory[]> => {
  const scannedDirectories: ScannedDirectory[] = [];

  for (const root of await resolveScanRoots(directories)) {
    if (signal.cancelled) break;

    scannedDirectories.push(
      await scanDirectory(root, catalogFileNames, signal)
    );
  }

  return scannedDirectories;
};

export const collectCandidates = (
  executables: KnownGameExecutable[],
  pathsByFileName: Map<string, string[]>
) => {
  const candidates = new Set<string>();

  for (const executable of executables) {
    const paths = pathsByFileName.get(executable.exe.toLowerCase());
    if (!paths) continue;

    for (const candidate of paths) candidates.add(candidate);
  }

  return candidates;
};
