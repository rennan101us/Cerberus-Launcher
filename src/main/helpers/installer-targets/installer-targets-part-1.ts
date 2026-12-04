import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { SystemPath } from "@main/services/system-path";

export const WINDOWS_GAME_DIRECTORIES = [
  String.raw`C:\Games`,
  String.raw`D:\Games`,
];

export const WINDOWS_DRIVE_GAME_FOLDERS = ["Games", "GOG Games"];

export const WINE_DRIVE_C_GAME_FOLDERS = [
  "",
  "Games",
  "GOG Games",
  "Program Files",
  "Program Files (x86)",
  "Program Files (x86)/DODI-Repacks",
  "Program Files/DODI-Repacks",
  "Program Files (x86)/Steam/steamapps/common",
  "Program Files/Steam/steamapps/common",
];

export const MODIFICATION_TIME_TOLERANCE_MS = 2000;

export const MAX_CHANGED_FOLDERS = 10;

export const SKIPPED_FOLDERS = new Set([
  "dodi-repacks",
  "steam",
  "steamlibrary",
  "steamapps",
  "epic games",
  "gog galaxy",
  "ubisoft",
  "ubisoft game launcher",
  "ea games",
  "ea app",
  "electronic arts",
  "origin",
  "origin games",
  "battle.net",
  "riot games",
  "rockstar games",
  "xboxgames",
  "windowsapps",
  "hydra",
  "common files",
  "internet explorer",
  "windows media player",
  "windows nt",
  "windowspowershell",
  "microsoft.net",
  "msbuild",
  "reference assemblies",
]);

export const ROOT_SKIPPED_FOLDERS = new Set([
  "games",
  "gog games",
  "program files",
  "program files (x86)",
  "programdata",
  "users",
  "windows",
  "windows.old",
  "openxr",
  "vrclient",
  "proton_shortcuts",
  "$recycle.bin",
  "$sysreset",
  "system volume information",
  "recovery",
  "perflogs",
  "msocache",
  "config.msi",
  "intel",
  "amd",
  "nvidia",
  "onedrivetemp",
  "$windows.~bt",
  "$windows.~ws",
  "$winreagent",
]);

export const isRootDirectory = (directory: string) =>
  path.basename(directory).toLowerCase() === "drive_c" ||
  path.win32.parse(directory).root === directory;

export const isSkippedFolder = (directory: string, folderName: string) => {
  const name = folderName.toLowerCase();
  return (
    SKIPPED_FOLDERS.has(name) ||
    (isRootDirectory(directory) && ROOT_SKIPPED_FOLDERS.has(name))
  );
};

export const isSameFolder = (first: string, second: string) =>
  process.platform === "win32"
    ? path.resolve(first).toLowerCase() === path.resolve(second).toLowerCase()
    : path.resolve(first) === path.resolve(second);

export const getChangedAt = (stats: fs.Stats) =>
  Math.max(stats.birthtimeMs, stats.mtimeMs);

export const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.filter((value): value is string => !!value)),
];

export const getWindowsTargetDirectories = (downloadPath: string) => {
  const drives = unique([
    "C:",
    "D:",
    process.env.SystemDrive,
    path.win32.parse(downloadPath).root.replace(/\\$/, ""),
  ]).map((drive) => drive.toUpperCase());

  return unique([
    ...WINDOWS_GAME_DIRECTORIES,
    ...drives.map((drive) => `${drive}\\`),
    ...drives.flatMap((drive) =>
      WINDOWS_DRIVE_GAME_FOLDERS.map((folder) =>
        path.win32.join(`${drive}\\`, folder)
      )
    ),
    process.env.ProgramFiles,
    process.env["ProgramFiles(x86)"],
  ]);
};

export const getWinePrefixTargetDirectories = (winePrefixPath: string | null) => {
  const prefixes = unique([
    winePrefixPath,
    process.env.WINEPREFIX ?? path.join(SystemPath.getPath("home"), ".wine"),
  ]);

  return prefixes.flatMap((prefix) =>
    WINE_DRIVE_C_GAME_FOLDERS.map((folder) =>
      path.join(prefix, "drive_c", folder)
    )
  );
};

export const collectBottleTargetDirs = (bottlePath: string): string[] => {
  const dirs = WINE_DRIVE_C_GAME_FOLDERS.map((folder) =>
    path.join(bottlePath, "drive_c", folder)
  );

  const dosdevicesDir = path.join(bottlePath, "dosdevices");
  if (fs.existsSync(dosdevicesDir)) {
    try {
      for (const dev of fs.readdirSync(dosdevicesDir)) {
        const lower = dev.toLowerCase();
        if (
          lower.startsWith("c") ||
          lower.startsWith("z") ||
          lower.includes("::")
        ) {
          continue;
        }
        try {
          const real = fs.realpathSync(path.join(dosdevicesDir, dev));
          for (const sub of [
            "",
            "Games",
            "GOG Games",
            "DODI-Repacks",
            "Steam/steamapps/common",
          ]) {
            const target = sub ? path.join(real, sub) : real;
            if (fs.existsSync(target)) {
              dirs.push(target);
            }
          }
        } catch {
          // ignore broken symlink
        }
      }
    } catch {
      // ignore
    }
  }

  return dirs;
};

export const getCrossOverTargetDirectories = (winePrefixPath: string | null) => {
  if (winePrefixPath) {
    return collectBottleTargetDirs(winePrefixPath);
  }

  const homeDir = SystemPath.getPath("home");
  const potentialBottleDirs: string[] = [
    path.join(
      homeDir,
      "Library",
      "Application Support",
      "CrossOver",
      "Bottles"
    ),
  ];

  try {
    const bottleDir = execFileSync(
      "/usr/bin/defaults",
      ["read", "com.codeweavers.CrossOver", "BottleDir"],
      { encoding: "utf-8", timeout: 1000 }
    ).trim();
    if (bottleDir && fs.existsSync(bottleDir)) {
      potentialBottleDirs.unshift(bottleDir);
    }
  } catch {
    // ignore
  }

  const targetDirs: string[] = [];
  for (const bDir of potentialBottleDirs) {
    if (fs.existsSync(bDir)) {
      try {
        const bottles = fs.readdirSync(bDir);
        for (const bottle of bottles) {
          targetDirs.push(...collectBottleTargetDirs(path.join(bDir, bottle)));
        }
      } catch {
        // ignore
      }
    }
  }

  return targetDirs;
};
