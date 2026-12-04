import { homedir } from "node:os";
import path from "node:path";
import { findEmulatorInDownloadDirectories } from "../find-emulator-in-download-directories.js";
import { getEmulatorVersion } from "../get-emulator-version.js";
import { searchInDirs, platformSearchDirs, isWindows, searchPortableWindows, windowsPortableDirs, windowsDriveRoots, isMac, findAppImage, linuxAppImageDirs, executableNamesForPlatform, findOnPath, tryFlatpak } from "./detect-emulator-part-1";
import type { DetectableBinary, DetectionResult } from "./detect-emulator-part-1";

export const findPlatformInstall = (
  binary: DetectableBinary,
  names: string[],
  downloadDirectories: string[],
  includeDriveRoots: boolean
): string | null => {
  const installed = searchInDirs(names, platformSearchDirs());
  if (installed) return installed;

  const downloaded = findEmulatorInDownloadDirectories(
    binary,
    downloadDirectories
  );
  if (downloaded) return downloaded;

  if (isWindows) {
    const portable = searchPortableWindows(names, windowsPortableDirs());
    if (portable || !includeDriveRoots) return portable;
    return searchPortableWindows(names, windowsDriveRoots());
  }
  if (isMac) return null;

  return findAppImage(
    binary.binary,
    [binary.binary, binary.displayName],
    linuxAppImageDirs()
  );
};

export const findMacAppBundle = (binary: DetectableBinary): string | null => {
  if (!isMac) return null;
  return searchInDirs(binary.macosBundleNames, [
    "/Applications",
    path.join(homedir(), "Applications"),
  ]);
};

export const detectEmulator = (
  binary: DetectableBinary,
  options?: {
    resolveVersion?: boolean;
    downloadDirectories?: string[];
    includeDriveRoots?: boolean;
  }
): DetectionResult | null => {
  const names = executableNamesForPlatform(binary);
  const resolveVersion = options?.resolveVersion ?? false;
  const versionFor = (executablePath: string): string | null =>
    resolveVersion ? getEmulatorVersion(executablePath, binary) : null;

  const app = findMacAppBundle(binary);
  if (app) {
    return { executablePath: app, detectedVersion: versionFor(app) };
  }

  const onPath = findOnPath(names);
  if (onPath) {
    return {
      executablePath: onPath,
      detectedVersion: versionFor(onPath),
    };
  }

  const installed = findPlatformInstall(
    binary,
    names,
    options?.downloadDirectories ?? [],
    options?.includeDriveRoots ?? false
  );
  if (installed) {
    return {
      executablePath: installed,
      detectedVersion: versionFor(installed),
    };
  }

  const flatpak = tryFlatpak(binary.flatpakIds);
  if (flatpak) {
    return {
      executablePath: flatpak,
      detectedVersion: null,
    };
  }

  return null;
};
