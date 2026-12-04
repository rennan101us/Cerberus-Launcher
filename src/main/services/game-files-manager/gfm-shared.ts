import fs from "node:fs";
import path from "node:path";
import { SevenZip } from "../7zip";
import { type ArchiveExtractors } from "../archive-extraction";
import { NativeAddon } from "../native-addon";
import { logger } from "../logger";
import { isPs4PkgPath } from "../ps4-pkg";

export const PROGRESS_THROTTLE_MS = 1000;

export const MAX_ARCHIVE_EXTRACTION_PASSES = 2;

export const INSTALLED_EXECUTABLE_MAX_DEPTH = 4;

export const PS4_PKG_SEARCH_DEPTH = 3;

export const findExtractedPs4Game = (
  directory: string,
  titleId: string,
  depth = 0
): string | undefined => {
  const candidate = path.join(directory, titleId);
  if (
    fs.existsSync(path.join(candidate, "eboot.bin")) &&
    fs.existsSync(path.join(candidate, "sce_sys", "param.sfo"))
  ) {
    return candidate;
  }
  if (depth >= PS4_PKG_SEARCH_DEPTH) return undefined;
  const entries =
    fs.existsSync(directory) && fs.statSync(directory).isDirectory()
      ? fs.readdirSync(directory, { withFileTypes: true })
      : [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = findExtractedPs4Game(
      path.join(directory, entry.name),
      titleId,
      depth + 1
    );
    if (found) return found;
  }
  return undefined;
};

export const findPs4Pkgs = async (directory: string, depth = 0): Promise<string[]> => {
  const entries = await fs.promises.readdir(directory, { withFileTypes: true });
  const found: string[] = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isFile() && isPs4PkgPath(entry.name)) {
      found.push(entryPath);
    } else if (entry.isDirectory() && depth < PS4_PKG_SEARCH_DEPTH) {
      found.push(...(await findPs4Pkgs(entryPath, depth + 1)));
    }
  }

  return found;
};

export const PS4_PKG_KIND_ORDER = { game: 0, patch: 1 } as const;

export const isInPlaceExtractionEnabled = async () => true;

export const archiveExtractors: Omit<ArchiveExtractors, "inPlaceEnabled"> = {
  inPlace: (options, onProgress) =>
    NativeAddon.extractArchiveInPlace(options, onProgress),
  hasInPlaceJournal: (archivePath) => {
    try {
      return NativeAddon.inPlaceJournalExists(archivePath);
    } catch {
      // Without the addon the in-place call fails too, and 7-Zip extracts.
      return false;
    }
  },
  sevenZip: (options, onProgress) => SevenZip.extractFile(options, onProgress),
  log: (message) => logger.info(`[GameFilesManager] ${message}`),
};
