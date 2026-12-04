import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { isExecutableNameExpectedForBinary } from "../is-executable-name-expected.js";

export interface DetectableBinary {
  binary: string;
  displayName: string;
  linuxNames: string[];
  windowsNames: string[];
  macosBundleNames: string[];
  flatpakIds: string[];
  versionFlags: string[];
  versionProbeDisabledPlatforms?: NodeJS.Platform[];
}

export const isWindows = process.platform === "win32";

export const isMac = process.platform === "darwin";

export const lookupOnPath = (name: string): string | null => {
  const cmd = isWindows ? "where" : "which";
  const result = spawnSync(cmd, [name], {
    encoding: "utf8",
    shell: false,
    timeout: 3000,
  });

  if (result.error || result.status !== 0) return null;

  const firstLine = result.stdout.split(/\r?\n/).find((line) => line.trim());
  if (!firstLine) return null;

  const resolved = firstLine.trim();
  return existsSync(resolved) ? resolved : null;
};

export const linuxSearchDirs = (): string[] => {
  const home = homedir();
  return [
    "/usr/bin",
    "/usr/local/bin",
    "/var/lib/flatpak/exports/bin",
    path.join(home, ".local", "bin"),
    path.join(home, ".local", "share", "flatpak", "exports", "bin"),
    path.join(home, "Applications"),
    "/opt",
  ];
};

export const linuxAppImageDirs = (): string[] => {
  const home = homedir();
  return [
    home,
    path.join(home, "Downloads"),
    path.join(home, "Desktop"),
    path.join(home, "Applications"),
    path.join(home, "AppImages"),
    path.join(home, ".local", "bin"),
    "/opt",
  ];
};

export const windowsSearchDirs = (): string[] => {
  const programFiles =
    process.env["ProgramFiles"] ?? String.raw`C:\Program Files`;
  const programFilesX86 =
    process.env["ProgramFiles(x86)"] ?? String.raw`C:\Program Files (x86)`;
  const localAppData =
    process.env["LOCALAPPDATA"] ??
    path.join(process.env["USERPROFILE"] ?? "", "AppData", "Local");

  const dirs: string[] = [];
  for (const root of [programFiles, programFilesX86, localAppData]) {
    dirs.push(root, path.join(root, "Programs"));
  }
  return dirs;
};

export const windowsPortableDirs = (): string[] => {
  const home = homedir();
  const dirs = [
    path.join(home, "Downloads"),
    path.join(home, "Desktop"),
    path.join(home, "Emulators"),
    String.raw`D:\Emulators`,
    String.raw`C:\Emulators`,
  ];
  const userProfile = process.env["USERPROFILE"];
  if (userProfile) {
    dirs.push(
      path.join(userProfile, "emudeck", "EmulationStation-DE", "Emulators")
    );
  }
  return dirs;
};

export const windowsDriveRoots = (): string[] => {
  const systemDrive = (process.env["SystemDrive"] ?? "C:").toUpperCase();
  const otherDrives = [..."CDEFGHIJKLMNOPQRSTUVWXYZ"]
    .map((letter) => `${letter}:`)
    .filter((drive) => drive !== systemDrive);
  return [systemDrive, ...otherDrives].map((drive) => `${drive}\\`);
};

export const binarySubdirName = (executableName: string): string => {
  const base = executableName.replace(/\.exe$/i, "");
  return base.split(/[-_]/)[0];
};

export const searchInDirs = (names: string[], dirs: string[]): string | null => {
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const name of names) {
      const direct = path.join(dir, name);
      if (existsSync(direct)) return direct;

      const sub = path.join(dir, binarySubdirName(name), name);
      if (existsSync(sub)) return sub;
    }
  }
  return null;
};

export const safeReaddir = (dir: string): string[] | null => {
  try {
    return readdirSync(dir);
  } catch {
    return null;
  }
};

export const safeIsDirectory = (target: string): boolean => {
  try {
    return statSync(target).isDirectory();
  } catch {
    return false;
  }
};

export const findNameIn = (dir: string, names: string[]): string | null => {
  for (const name of names) {
    const candidate = path.join(dir, name);
    if (existsSync(candidate)) return candidate;
  }
  return null;
};

export const searchPortableWindows = (
  names: string[],
  dirs: string[]
): string | null => {
  for (const dir of dirs) {
    const entries = existsSync(dir) ? safeReaddir(dir) : null;
    if (!entries) continue;
    for (const entry of entries) {
      const sub = path.join(dir, entry);
      if (!safeIsDirectory(sub)) continue;
      const hit = findNameIn(sub, names);
      if (hit) return hit;
    }
  }
  return null;
};

export const findAppImage = (
  binaryName: string,
  binaryKeywords: string[],
  dirs: string[]
): string | null => {
  for (const dir of dirs) {
    const entries = existsSync(dir) ? safeReaddir(dir) : null;
    if (!entries) continue;
    for (const entry of entries) {
      const lower = entry.toLowerCase();
      if (!lower.endsWith(".appimage")) continue;
      if (!binaryKeywords.some((k) => lower.includes(k.toLowerCase()))) {
        continue;
      }
      const full = path.join(dir, entry);
      if (!isExecutableNameExpectedForBinary(full, { binary: binaryName })) {
        continue;
      }
      if (existsSync(full)) return full;
    }
  }
  return null;
};

export const flatpakSystemDir = "/var/lib/flatpak/exports/bin";

export const tryFlatpak = (flatpakIds: string[]): string | null => {
  if (process.platform !== "linux") return null;

  for (const id of flatpakIds) {
    const result = spawnSync("flatpak", ["info", id], {
      encoding: "utf8",
      shell: false,
      timeout: 3000,
    });
    if (result.error || result.status !== 0) continue;

    const userWrapper = path.join(
      homedir(),
      ".local",
      "share",
      "flatpak",
      "exports",
      "bin",
      id
    );
    if (existsSync(userWrapper)) return userWrapper;

    const systemWrapper = path.join(flatpakSystemDir, id);
    if (existsSync(systemWrapper)) return systemWrapper;
  }

  return null;
};

export interface DetectionResult {
  executablePath: string;
  detectedVersion: string | null;
}

export const executableNamesForPlatform = (binary: DetectableBinary): string[] =>
  isWindows ? binary.windowsNames : binary.linuxNames;

export const findOnPath = (names: string[]): string | null => {
  for (const name of names) {
    const executable = lookupOnPath(name);
    if (executable) return executable;
  }
  return null;
};

export const platformSearchDirs = (): string[] => {
  if (isWindows) return windowsSearchDirs();
  if (isMac) return [];
  return linuxSearchDirs();
};
