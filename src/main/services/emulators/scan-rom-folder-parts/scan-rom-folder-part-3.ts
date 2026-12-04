import type { Dirent } from "node:fs";
import path from "node:path";
import type { KnownBinary } from "../known-binaries";
import { logger } from "../../logger";
import { MAX_COLLECTED_FILES, safeRealpath, safeReaddirTypes, computeDirSize, safeStatSize, safeFileSize, classifyForSystem, matchesExtension } from "./scan-rom-folder-part-1";
import { collectPs4Directory, collectEntries, keepPs4GamePkgs, dedupGames } from "./scan-rom-folder-part-2";
import type { Candidate, GameGroup, ScanOptions, ScanResult, ScannedGame } from "./scan-rom-folder-part-1";

export const collectCandidates = async (
  rootPath: string,
  binary: KnownBinary,
  scanSubfolders: boolean,
  signal?: { cancelled: boolean }
): Promise<{ candidates: Candidate[]; unsupportedPackages: string[] }> => {
  const candidates: Candidate[] = [];
  const queue: string[] = [rootPath];
  const seen = new Set<string>();

  for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
    if (signal?.cancelled) break;
    if (candidates.length >= MAX_COLLECTED_FILES) {
      logger.warn("ROM scan stopped at file cap", {
        rootPath,
        cap: MAX_COLLECTED_FILES,
      });
      break;
    }

    const real = await safeRealpath(dir);
    if (real === null || seen.has(real)) continue;
    seen.add(real);

    const entries = await safeReaddirTypes(dir);
    if (!entries) continue;

    if (binary.system === "ps4") {
      collectPs4Directory(
        dir,
        entries,
        scanSubfolders || dir === rootPath,
        candidates,
        queue
      );
      continue;
    }

    collectEntries(
      entries,
      dir,
      binary,
      scanSubfolders,
      candidates,
      queue,
      signal
    );
  }

  if (binary.system === "ps4") {
    const { kept, skipped } = await keepPs4GamePkgs(candidates);
    return { candidates: kept, unsupportedPackages: skipped };
  }
  return { candidates, unsupportedPackages: [] };
};

export const sizeGame = async (
  game: GameGroup,
  signal?: { cancelled: boolean }
): Promise<{ countedFiles: number; sizeBytes: number }> => {
  let gameSize = 0;
  let countedFiles = 0;

  if (game.primary.isMarkerDir) {
    gameSize += await computeDirSize(game.primary.fullPath, signal);
    countedFiles = 1;
  } else {
    const size = await safeStatSize(game.primary.fullPath);
    if (size !== null) {
      countedFiles = 1;
      gameSize += size;
    }
  }

  for (const sidecar of game.sidecars) {
    if (signal?.cancelled) break;
    gameSize += await safeFileSize(sidecar.fullPath);
  }

  return { countedFiles, sizeBytes: gameSize };
};

export const scanRomFolder = async (
  rootPath: string,
  binary: KnownBinary,
  scanSubfolders: boolean,
  options?: ScanOptions
): Promise<ScanResult> => {
  const { candidates, unsupportedPackages } = await collectCandidates(
    rootPath,
    binary,
    scanSubfolders,
    options?.signal
  );
  const games = dedupGames(binary, candidates);
  const total = games.length;

  let fileCount = 0;
  let sizeBytes = 0;
  let processed = 0;
  const scannedGames: ScannedGame[] = [];

  options?.onProgress?.({ processed: 0, total, currentFile: null, kept: 0 });

  for (const game of games) {
    if (options?.signal?.cancelled) break;

    const classification = await classifyForSystem(game.primary, binary.system);
    if (classification !== "skip") {
      const sized = await sizeGame(game, options?.signal);
      if (classification === "ok") {
        fileCount += sized.countedFiles;
        sizeBytes += sized.sizeBytes;
      }
      scannedGames.push({
        primaryPath: game.primary.fullPath,
        name: game.primary.name,
        sizeBytes: sized.sizeBytes,
        wrongPlatform: classification === "wrong-platform",
      });
    }

    processed += 1;
    options?.onProgress?.({
      processed,
      total,
      currentFile: game.primary.name,
      kept: scannedGames.length,
    });
  }

  return { fileCount, sizeBytes, games: scannedGames, unsupportedPackages };
};

export const countRomGroups = async (
  rootPath: string,
  binary: KnownBinary,
  scanSubfolders: boolean,
  signal?: { cancelled: boolean }
): Promise<number> => {
  const { candidates } = await collectCandidates(
    rootPath,
    binary,
    scanSubfolders,
    signal
  );
  return dedupGames(binary, candidates).length;
};

export interface CollectedRomFile {
  fullPath: string;
  name: string;
  sizeBytes: number;
}

export const collectFileEntry = async (
  entry: Dirent,
  dir: string,
  extensions: string[],
  scanSubfolders: boolean,
  out: CollectedRomFile[],
  queue: string[]
): Promise<void> => {
  const full = path.join(dir, entry.name);

  if (entry.isDirectory()) {
    if (scanSubfolders) queue.push(full);
    return;
  }

  if (!entry.isFile()) return;
  if (!matchesExtension(entry.name, extensions)) return;

  out.push({
    fullPath: full,
    name: entry.name,
    sizeBytes: await safeFileSize(full),
  });
};

export const collectFilesByExtension = async (
  rootPath: string,
  extensions: string[],
  scanSubfolders: boolean,
  signal?: AbortSignal
): Promise<CollectedRomFile[]> => {
  const out: CollectedRomFile[] = [];
  const queue: string[] = [rootPath];
  const seen = new Set<string>();

  for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
    if (signal?.aborted) break;
    if (out.length >= MAX_COLLECTED_FILES) {
      logger.warn("ROM scan stopped at file cap", {
        rootPath,
        cap: MAX_COLLECTED_FILES,
      });
      break;
    }

    const real = await safeRealpath(dir);
    if (real === null || seen.has(real)) continue;
    seen.add(real);

    const entries = await safeReaddirTypes(dir);
    if (!entries) continue;

    for (const entry of entries) {
      if (signal?.aborted) break;
      await collectFileEntry(
        entry,
        dir,
        extensions,
        scanSubfolders,
        out,
        queue
      );
    }
  }

  return out;
};
