import fs from "node:fs";
import path from "node:path";
import { patchSingleDir } from "./wine-temp-interceptor.js";
import {
  getBottleToolTargetDirs,
  syncExtractorTools,
} from "./wine-tool-sync.js";

export {
  startRepackTempInterceptor,
  type TempInterceptorHandle,
} from "./wine-temp-interceptor.js";
export {
  getBottleToolTargetDirs,
  syncExtractorTools,
  type SyncToolsResult,
} from "./wine-tool-sync.js";
export {
  applyInstallerSafeBottleConfig,
  restoreBottleOptimalConfig,
} from "./installer-safe-bottle.js";

export interface RepackDetectionResult {
  isRepack: boolean;
  isFitGirl: boolean;
  reason?: string;
}

/** Detects FitGirl / DODI / Inno-based repacks that need Wine Safe Mode on Apple Silicon. */
export function detectRepackInstaller(
  installerPath: string
): RepackDetectionResult {
  const normalized = installerPath.toLowerCase();
  const baseName = path.basename(normalized);
  const parentDir = path.dirname(installerPath);
  const grandParentDir = path.dirname(parentDir);

  if (normalized.includes("fitgirl")) {
    return {
      isRepack: true,
      isFitGirl: true,
      reason: "FitGirl path signature matched",
    };
  }

  const checkDirs = [parentDir];
  if (grandParentDir && grandParentDir !== parentDir)
    checkDirs.push(grandParentDir);

  for (const dir of checkDirs) {
    let entries: string[] = [];
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        entries = fs.readdirSync(dir).map((entry) => entry.toLowerCase());
      }
    } catch {
      entries = [];
    }

    if (
      entries.some(
        (name) =>
          /^fg-.*\.bin$/i.test(name) ||
          name.includes("verify bin files") ||
          name.startsWith("fitgirl") ||
          name.includes("fitgirl-bins")
      ) ||
      fs.existsSync(path.join(dir, "MD5", "fitgirl-bins.md5"))
    ) {
      return {
        isRepack: true,
        isFitGirl: true,
        reason: "FitGirl archive/MD5 layout matched",
      };
    }

    const hasBinArchives = entries.some((n) =>
      /^(?:(?:data|setup|fg)[-_0-9a-z]*\.bin|.*\.doi)$/i.test(n)
    );
    if (
      normalized.includes("dodi") ||
      normalized.includes("repack") ||
      normalized.includes("elamigos") ||
      ((baseName === "setup.exe" || baseName === "installer.exe") &&
        hasBinArchives)
    ) {
      return {
        isRepack: true,
        isFitGirl: false,
        reason: hasBinArchives
          ? "Multi-part .bin setup installer detected"
          : "Repack path signature matched",
      };
    }
  }

  return { isRepack: false, isFitGirl: false };
}

/**
 * Returns env overrides injected via CrossOver `--env` CLI flag so `cxbottle.conf`
 * MSync/D3DMetal/AVX settings cannot overwrite safe installer defaults.
 */
export function buildInstallerEnvOverrides(
  isRepack: boolean
): Record<string, string> {
  if (!isRepack) {
    return {
      WINED3DMETAL: "0",
      D3DM_MTL4: "0",
      DXVK_HUD: "0",
      MTL_HUD_ENABLED: "0",
      WINEDEBUG: "-all",
    };
  }

  return {
    WINEMSYNC: "0",
    WINEESYNC: "0",
    WINED3DMETAL: "0",
    D3DM_MTL4: "0",
    DXVK_HUD: "0",
    MTL_HUD_ENABLED: "0",
    ROSETTA_ADVERTISE_AVX: "0",
    ROSETTA_ENABLE_AVX: "0",
    WINEDLLOVERRIDES: "isdone=n,b;unarc=n,b",
    WINE_LARGE_ADDRESS_AWARE: "0",
    WINE_CPU_TOPOLOGY: "2:0,1",
    NUMBER_OF_PROCESSORS: "2",
    OMP_NUM_THREADS: "2",
    WINEDEBUG: "-all",
    PATH: "C:\\windows\\system32;C:\\windows;C:\\_fg_inst",
  };
}

/** Builds CrossOver `bin/wine` CLI args with `--winver`, `--dll`, and single `--env` string. */
export function buildInstallerWineArgs(options: {
  bottleName: string;
  windowsWorkingDir: string;
  windowsPath: string;
  ext: string;
  isRepack: boolean;
  extraArgs?: string[];
  envOverrides: Record<string, string>;
}): string[] {
  const args = [
    "--bottle",
    options.bottleName,
    "--workdir",
    options.windowsWorkingDir,
    "--wait-children",
  ];

  const envPairs = Object.entries(options.envOverrides)
    .filter(([, val]) => val !== undefined && val !== "")
    .map(([key, val]) => `${key}=${val}`);
  if (envPairs.length > 0) args.push("--env", envPairs.join(" "));

  const extraArgs = options.extraArgs ?? [];
  const lowerExt = options.ext.toLowerCase();
  if (lowerExt === ".msi") {
    args.push("--cx-app", "msiexec", "/i", options.windowsPath, ...extraArgs);
  } else if (lowerExt === ".bat" || lowerExt === ".cmd") {
    args.push("--cx-app", "cmd", "/c", options.windowsPath, ...extraArgs);
  } else {
    args.push("--cx-app", options.windowsPath, ...extraArgs);
  }

  return args;
}

/** Maps an external installer folder into `C:\_fg_inst` to keep paths short for ISDone/xtool. */
export function prepareShortInstallerLink(
  bottleDir: string,
  installerDir: string,
  installerFileName: string
): { windowsPath: string; windowsWorkingDir: string; linkPath: string | null } {
  const driveC = path.join(bottleDir, "drive_c");
  const linkPath = path.join(driveC, "_fg_inst");

  try {
    fs.mkdirSync(driveC, { recursive: true });
    if (fs.existsSync(linkPath) || fs.lstatSync(linkPath)) {
      const stat = fs.lstatSync(linkPath);
      if (stat.isSymbolicLink() || stat.isFile()) {
        fs.unlinkSync(linkPath);
      }
    }
  } catch {
    // linkPath does not exist
  }

  try {
    if (!fs.existsSync(linkPath)) {
      fs.symlinkSync(installerDir, linkPath, "dir");
      return {
        windowsWorkingDir: `C:\\_fg_inst`,
        windowsPath: `C:\\_fg_inst\\${installerFileName}`,
        linkPath,
      };
    }
  } catch {
    // Caller falls back to standard toWineWindowsPath
  }
  return { windowsWorkingDir: "", windowsPath: "", linkPath: null };
}

export function removeShortInstallerLink(linkPath: string | null): void {
  if (!linkPath) return;
  try {
    const stat = fs.lstatSync(linkPath);
    if (stat.isSymbolicLink()) fs.unlinkSync(linkPath);
  } catch {
    // Ignore missing link
  }
}

/**
 * Maps a short `C:\_fg_tmp` symlink inside the bottle to a temporary folder on the
 * same volume as the repack installer (e.g. external SSD). This prevents Unarc.dll
 * error -11 ("Unable to write data to disk") caused by low internal disk space or
 * spaces/long paths in `/Volumes/...`.
 */
export function prepareShortRepackTempLink(
  bottleDir: string,
  installerDir: string
): {
  windowsTempDir: string;
  linkPath: string | null;
  hostTempDir: string | null;
} {
  const driveC = path.join(bottleDir, "drive_c");
  const linkPath = path.join(driveC, "_fg_tmp");
  const hostTempDir = path.join(installerDir, ".cerberus-repack-tmp");

  try {
    fs.mkdirSync(driveC, { recursive: true });
    fs.mkdirSync(hostTempDir, { recursive: true });
    try {
      const stat = fs.lstatSync(linkPath);
      if (stat.isSymbolicLink() || stat.isFile()) {
        fs.unlinkSync(linkPath);
      }
    } catch {
      // linkPath does not exist
    }
    if (!fs.existsSync(linkPath)) {
      fs.symlinkSync(hostTempDir, linkPath, "dir");
      return { windowsTempDir: "C:\\_fg_tmp", linkPath, hostTempDir };
    }
  } catch {
    // Fallback to bottle default Temp
  }
  return { windowsTempDir: "", linkPath: null, hostTempDir: null };
}

export function removeShortRepackTempLink(
  linkPath: string | null,
  hostTempDir: string | null
): void {
  removeShortInstallerLink(linkPath);
  if (hostTempDir) {
    try {
      fs.rmSync(hostTempDir, { recursive: true, force: true });
    } catch {
      // Ignore locked temp files
    }
  }
}

/** Cleans stale Inno Setup `is-*.tmp` folders left by aborted repack runs. */
export function cleanupStaleInnoTempDirs(bottleDir: string): number {
  const usersDir = path.join(bottleDir, "drive_c", "users");
  const tempRoots = [
    path.join(bottleDir, "drive_c", "windows", "temp"),
    path.join(usersDir, "crossover", "AppData", "Local", "Temp"),
    path.join(usersDir, "crossover", "Temp"),
  ];

  if (fs.existsSync(usersDir)) {
    try {
      const userEntries = fs.readdirSync(usersDir, { withFileTypes: true });
      for (const u of userEntries) {
        if (!u.isDirectory()) continue;
        const uTemp = path.join(usersDir, u.name, "AppData", "Local", "Temp");
        if (!tempRoots.includes(uTemp)) tempRoots.push(uTemp);
      }
    } catch {
      // ignore
    }
  }

  let removed = 0;
  for (const tempRoot of tempRoots) {
    if (!fs.existsSync(tempRoot)) continue;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(tempRoot, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || !/^is-.*\.tmp$/i.test(entry.name)) continue;
      try {
        fs.rmSync(path.join(tempRoot, entry.name), {
          recursive: true,
          force: true,
        });
        removed += 1;
      } catch {
        // Ignore locked entries
      }
    }
  }

  // Purge stray 0-byte wizard DLLs from system32 to prevent Inno Setup "Cannot Import dll"
  const sys32 = path.join(bottleDir, "drive_c", "windows", "system32");
  for (const lib of [
    "idp.dll",
    "botva2.dll",
    "bass.dll",
    "callbackctrl.dll",
    "innocallback.dll",
    "wintb.dll",
    "isdone.dll",
  ]) {
    try {
      const p = path.join(sys32, lib);
      if (fs.existsSync(p) && fs.statSync(p).size < 1024) fs.unlinkSync(p);
    } catch {
      // ignore
    }
  }

  return removed;
}

/**
 * Automatically inspects and patches FitGirl / Inno repack folders with optimized,
 * thread-paced `cls.ini` and `arc.ini` settings (1-2 threads, 512MB RAM caps)
 * to prevent pipe deadlocks and 0.5% installer freezing on Apple Silicon Wine.
 */
export function autoFixFitGirlRepack(
  installerDir: string,
  bottleDir?: string
): boolean {
  if (!fs.existsSync(installerDir)) return false;
  const stat = fs.statSync(installerDir);
  const targetDir = stat.isDirectory()
    ? installerDir
    : path.dirname(installerDir);
  let anyApplied = false;

  // Clean any 0-byte stray files in installerDir
  for (const lib of [
    "idp.dll",
    "botva2.dll",
    "bass.dll",
    "callbackctrl.dll",
    "innocallback.dll",
    "wintb.dll",
    "isdone.dll",
  ]) {
    try {
      const p = path.join(targetDir, lib);
      if (fs.existsSync(p) && fs.statSync(p).size < 1024) fs.unlinkSync(p);
    } catch {
      // ignore
    }
  }

  try {
    if (patchSingleDir(targetDir)) anyApplied = true;
    const files = fs.readdirSync(targetDir, { withFileTypes: true });
    for (const file of files) {
      if (
        file.isDirectory() &&
        patchSingleDir(path.join(targetDir, file.name))
      ) {
        anyApplied = true;
      }
    }
    if (bottleDir && fs.existsSync(bottleDir)) {
      syncExtractorTools([targetDir], getBottleToolTargetDirs(bottleDir));
    }
  } catch {
    // Non-fatal
  }

  if (anyApplied) {
    void import("../app-log-hub.js")
      .then(({ AppLogHub }) => {
        AppLogHub.info(
          "crossover",
          `[FitGirl Auto-Fix] Configurações de descompressão blindada (1-2 threads / 512MB RAM) aplicadas em: ${targetDir}`
        );
      })
      .catch(() => {});
  }
  return anyApplied;
}
