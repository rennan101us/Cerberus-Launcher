import { randomUUID } from "node:crypto";
import { chunk } from "lodash-es";
import { HydraApi, emulators, logger, mergeImportedProfileGames } from "@main/services";
import { fetchShopDetailsForSkus, type LaunchboxShopDetailsEntry } from "@main/services/emulators";
import type { EmulatorSystem, RomFolder } from "@types";
import { PROFILE_BATCH_CHUNK_SIZE } from "./import-launchbox-roms-part-1";

export const syncProfileBatch = async (
  objectIds: string[],
  signal?: AbortSignal
) => {
  if (objectIds.length === 0) return;

  const chunks = chunk(objectIds, PROFILE_BATCH_CHUNK_SIZE);
  const syncedObjectIds: string[] = [];

  for (const objectIdChunk of chunks) {
    if (signal?.aborted) break;
    const payload = objectIdChunk.map((objectId) => ({
      objectId,
      shop: "launchbox",
      playTimeInMilliseconds: 0,
      lastTimePlayed: null,
    }));
    try {
      await HydraApi.post("/profile/games/batch", payload, { signal });
      syncedObjectIds.push(...objectIdChunk);
    } catch (err) {
      if (signal?.aborted) break;
      logger.error("Failed to batch-sync launchbox games to profile", err);
    }
  }

  await mergeImportedProfileGames("launchbox", syncedObjectIds);
};

export const persistRomFolder = async (
  system: EmulatorSystem,
  folderPath: string,
  scanSubfolders: boolean,
  fileCount: number,
  sizeBytes: number
) => {
  await emulators.updateEmulatorConfig(system, (current) => {
    const existing = current.romFolders.find((f) => f.path === folderPath);
    const updated: RomFolder = {
      id: existing?.id ?? randomUUID(),
      path: folderPath,
      scanSubfolders,
      fileCount,
      sizeBytes,
      lastScanAt: Date.now(),
    };

    const nextFolders = existing
      ? current.romFolders.map((f) => (f.path === folderPath ? updated : f))
      : [...current.romFolders, updated];

    return emulators.recomputeTotals({
      ...current,
      romFolders: nextFolders,
    });
  });
};

export const ensureRomFolderRegistered = async (
  system: EmulatorSystem,
  folderPath: string,
  scanSubfolders: boolean
) => {
  await emulators.updateEmulatorConfig(system, (current) => {
    if (current.romFolders.some((f) => f.path === folderPath)) return current;

    const folder: RomFolder = {
      id: randomUUID(),
      path: folderPath,
      scanSubfolders,
      fileCount: 0,
      sizeBytes: 0,
      lastScanAt: null,
    };

    return emulators.recomputeTotals({
      ...current,
      romFolders: [...current.romFolders, folder],
    });
  });
};

export type ProgressPhase = "scanning" | "matching";

export type UnmatchedReason = "wrong_platform" | "unmatched";

export interface UnmatchedFile {
  name: string;
  reason: UnmatchedReason | "unsupported_package";
}

export type LaunchboxImportProgress = {
  type: "progress";
  phase: ProgressPhase;
  processed: number;
  total: number;
  percent: number;
  currentFile: string | null;
  status: "matched" | UnmatchedReason | null;
  discovered: number;
  matched: number;
  sizeBytes: number;
};

export const SCAN_BAND = 15;

export const EXTRACT_BAND = 70;

export const SYSTEM_CATALOGUE_PLATFORMS: Record<EmulatorSystem, string[]> = {
  ps1: ["Sony Playstation"],
  ps2: ["Sony Playstation 2"],
  ps3: ["Sony Playstation 3"],
  ps4: ["Sony Playstation 4"],
  psp: ["Sony PSP"],
  dolphin: ["Nintendo GameCube", "Nintendo Wii"],
};

export const normalizePlatformName = (value: string): string =>
  value.trim().toLowerCase().replace(/\s+/g, " ");

export const entryMatchesSystemPlatform = (
  entry: LaunchboxShopDetailsEntry,
  system: EmulatorSystem
): boolean => {
  const raw = entry.platform ?? entry.data?.platform ?? "";
  if (!raw) return true;
  const normalized = normalizePlatformName(raw);
  return SYSTEM_CATALOGUE_PLATFORMS[system].some(
    (platform) => normalizePlatformName(platform) === normalized
  );
};

export interface LaunchboxImportResult {
  fileCount: number;
  sizeBytes: number;
  matched: number;
  unmatched: number;
  unmatchedFiles: UnmatchedFile[];
  unsupportedPackages: number;
  cancelled: boolean;
}

export type ScannedGameInfo = {
  folderPath: string;
  primaryPath: string;
  name: string;
  sizeBytes: number;
  wrongPlatform: boolean;
};

export interface GameSku {
  game: ScannedGameInfo;
  sku: string | null;
}

export interface EnrichedGame {
  game: ScannedGameInfo;
  sku: string | null;
  entry: LaunchboxShopDetailsEntry | null;
  groupKey: string;
  reason: "matched" | UnmatchedReason;
}

export type SkuLookup = Awaited<ReturnType<typeof fetchShopDetailsForSkus>>;

export type TitleByFolder = Map<string, { folderPath: string; sizeBytes: number }>;

export type DiscsByTitle = Map<
  string,
  { primaryPath: string; name: string; sku: string | null }[]
>;

export type ProgressFn = (payload: LaunchboxImportProgress) => void;

export const cancelledResult = (
  fileCount = 0,
  sizeBytes = 0,
  matched = 0,
  unmatched = 0,
  unmatchedFiles: UnmatchedFile[] = []
): LaunchboxImportResult => ({
  fileCount,
  sizeBytes,
  matched,
  unmatched,
  unmatchedFiles,
  unsupportedPackages: 0,
  cancelled: true,
});

export type ScanReporter = (
  processed: number,
  total: number,
  currentFile: string | null,
  kept: number
) => void;
