import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";
import type { MacOSCompatibilityOptions } from "@types";
import { CrossOverDetector } from "../crossover-detector";
import { hasTrackedGamesRunning } from "../../game-running-state";
import {
  autoFixFitGirlRepack,
  applyInstallerSafeBottleConfig,
  buildInstallerEnvOverrides,
  buildInstallerWineArgs,
  cleanupStaleInnoTempDirs,
  detectRepackInstaller,
  prepareShortInstallerLink,
  removeShortInstallerLink,
  restoreBottleOptimalConfig,
  startRepackTempInterceptor,
  type RepackDetectionResult,
} from "../wine-installer-helpers";

export {
  autoFixFitGirlRepack,
  applyInstallerSafeBottleConfig,
  buildInstallerEnvOverrides,
  buildInstallerWineArgs,
  cleanupStaleInnoTempDirs,
  detectRepackInstaller,
  prepareShortInstallerLink,
  removeShortInstallerLink,
  restoreBottleOptimalConfig,
  startRepackTempInterceptor,
  type RepackDetectionResult,
};

export const execFileAsync = promisify(execFile);

export interface CrossOverInstallerOptions {
  installerPath: string;
  bottleName?: string;
  extraArgs?: string[];
  compatibility?: MacOSCompatibilityOptions;
  onExit?: (code: number | null) => void;
}

export async function flushIdleBottleWineserver(
  bottleDir: string,
  bottlesDir: string
): Promise<boolean> {
  if (hasTrackedGamesRunning()) {
    return false;
  }

  const wineserverBin = CrossOverDetector.getBinaryPath("wineserver");
  if (!wineserverBin || !fs.existsSync(wineserverBin)) {
    return false;
  }

  try {
    await execFileAsync(wineserverBin, ["-k"], {
      env: {
        ...(process.env as Record<string, string>),
        WINEPREFIX: bottleDir,
        CX_BOTTLE_PATH: bottlesDir,
      },
      timeout: 8000,
    });
    return true;
  } catch {
    // No active wineserver for this bottle
    return false;
  }
}

export const KNOWN_PLAYER_INI_FILES = new Set([
  "steam_emu.ini",
  "tenoke.ini",
  "ds.ini",
  "flt.ini",
  "codex.ini",
  "rune.ini",
  "onlinefix.ini",
  "onlinefix64.ini",
  "ali213.ini",
  "valve.ini",
  "smartsteamemu.ini",
  "cream_api.ini",
  "hlm.ini",
  "skidrow.ini",
  "3dmgame.ini",
  "configs.user.ini",
  "steam_api.ini",
]);

export const GENERIC_PARENT_DIRS = new Set([
  "binaries",
  "win64",
  "win32",
  "x64",
  "x86",
  "shipping",
  "retail",
  "bin",
  "game",
]);

export interface CrossOverLaunchOptions {
  executablePath: string;
  args?: string[];
  launchOptions?: string | null;
  compatibility?: MacOSCompatibilityOptions;
  cwd?: string;
  onExit?: (code: number | null) => void;
  waitChildren?: boolean;
}
