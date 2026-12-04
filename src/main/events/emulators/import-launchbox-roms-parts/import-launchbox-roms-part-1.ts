import path from "node:path";
import { baseNameWithoutExt } from "../import-progress-utils";
import { logger } from "@main/services";
import { clearFinishedDownload } from "@main/helpers";
import { mergeScannedDiscs } from "@main/helpers/classics-executable-disc";
import { type LaunchboxShopDetailsEntry } from "@main/services/emulators";
import { gamesShopAssetsSublevel, gamesShopCacheSublevel, gamesSublevel, levelKeys } from "@main/level";
import { AchievementWatcherManager } from "@main/services/achievements/achievement-watcher-manager";
import type { ClassicsDisc, EmulatorSystem, ShopAssets, ShopDetails } from "@types";

export interface FolderInput {
  path: string;
  scanSubfolders: boolean;
}

export const PROFILE_BATCH_CHUNK_SIZE = 100;

export type CancelSignal = {
  cancelled: boolean;
  abortController?: AbortController;
};

export const inflight = new Map<string, CancelSignal>();

export const lookupYmlSku = (
  index: Map<string, string>,
  primaryPath: string
): string | null => {
  const norm = path.normalize(primaryPath).replace(/[\\/]+$/, "");
  return (
    index.get(norm) ??
    index.get(path.basename(norm)) ??
    index.get(path.basename(path.dirname(norm))) ??
    null
  );
};

export const ymlValueForGame = (primaryPath: string): string =>
  path.basename(primaryPath).toUpperCase() === "PS3_GAME"
    ? path.dirname(primaryPath)
    : primaryPath;

export const mapToShopDetails = (
  objectId: string,
  entry: LaunchboxShopDetailsEntry,
  language: string
): ShopDetails => {
  const data = entry.data;
  const description = data?.description ?? "";
  return {
    objectId,
    descriptionLanguage: language,
    name: data?.title ?? "",
    platform: entry.platform ?? data?.platform ?? undefined,
    skus: entry.skus ?? undefined,
    steam_appid: 0,
    detailed_description: description,
    about_the_game: description,
    short_description: "",
    developers: data?.developers ?? [],
    publishers: data?.publishers ?? [],
    genres: (data?.genres ?? []).map((name, index) => ({
      id: String(index),
      name,
    })),
    movies: undefined,
    supported_languages: "",
    screenshots: (data?.screenshots ?? []).map((url, index) => ({
      id: index,
      path_thumbnail: url,
      path_full: url,
    })),
    pc_requirements: { minimum: "", recommended: "" },
    mac_requirements: { minimum: "", recommended: "" },
    linux_requirements: { minimum: "", recommended: "" },
    release_date: {
      coming_soon: false,
      date: data?.releaseDate ?? "",
    },
    content_descriptors: { ids: [] },
  };
};

export const DISC_LABEL_REGEX = /\b(?:disc|cd|disk)\s*(\d+)\b/i;

export const parseDiscNumber = (fileName: string): number | null => {
  const match = DISC_LABEL_REGEX.exec(fileName);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) ? num : null;
};

export const stripDiscMarker = (fileName: string): string => {
  const base = fileName.replace(/\.[^.]+$/, "");
  return base
    .replace(/\s*[([][^()\]]*?(?:disc|cd|disk)\s*\d+[^()\]]*?[)\]]/gi, "")
    .replace(/\s*-\s*(?:disc|cd|disk)\s*\d+\b/gi, "")
    .replace(/\s+(?:disc|cd|disk)\s*\d+\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
};

export const buildDiscList = (
  files: { primaryPath: string; name: string; sku: string | null }[]
): ClassicsDisc[] => {
  const sorted = [...files].sort((a, b) => {
    const ad = parseDiscNumber(a.name);
    const bd = parseDiscNumber(b.name);
    if (ad !== null && bd !== null) return ad - bd;
    if (ad !== null) return -1;
    if (bd !== null) return 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  return sorted.map((f, index) => {
    const detected = parseDiscNumber(f.name);
    const discNumber = detected ?? index + 1;
    const label =
      detected !== null || sorted.length > 1
        ? `Disc ${discNumber}`
        : baseNameWithoutExt(f.name);
    return {
      path: f.primaryPath,
      label,
      fileName: f.name,
      sku: f.sku,
    };
  });
};

export const SYSTEM_DEFAULT_PLATFORM: Record<EmulatorSystem, string | null> = {
  ps1: "PlayStation",
  ps2: "PlayStation 2",
  ps3: "PlayStation 3",
  ps4: "PlayStation 4",
  psp: "PlayStation Portable",
  dolphin: null,
};

export const persistEntryLocally = async (
  entry: LaunchboxShopDetailsEntry,
  language: string,
  discs: ClassicsDisc[],
  defaultPlatform: string | null,
  romSizeBytes: number | null
) => {
  const shop = "launchbox" as const;
  const objectId = entry.objectId;
  const gameKey = levelKeys.game(shop, objectId);
  const cacheKey = levelKeys.gameShopCacheItem(shop, objectId, language);

  const shopDetails = mapToShopDetails(objectId, entry, language);
  await gamesShopCacheSublevel.put(cacheKey, shopDetails).catch((err) => {
    logger.error("Could not cache launchbox shop details", err);
  });

  const assetsSource = entry.data?.assets;
  const fallbackTitle = entry.data?.title ?? "";
  const assets: ShopAssets = {
    objectId,
    shop,
    title: assetsSource?.title ?? fallbackTitle,
    iconUrl: assetsSource?.iconUrl ?? null,
    libraryHeroImageUrl: assetsSource?.libraryHeroImageUrl ?? null,
    libraryImageUrl: assetsSource?.libraryImageUrl ?? null,
    logoImageUrl: assetsSource?.logoImageUrl ?? null,
    logoPosition: null,
    coverImageUrl: null,
    downloadSources: [],
  };

  await gamesShopAssetsSublevel
    .put(levelKeys.game(shop, objectId), { ...assets, updatedAt: Date.now() })
    .catch((err) => {
      logger.error("Could not cache launchbox assets", err);
    });

  const platform =
    entry.platform ?? entry.data?.platform ?? defaultPlatform ?? null;

  const existing = await gamesSublevel.get(gameKey);
  if (existing) {
    await clearFinishedDownload(shop, objectId);
    existing.isDeleted = false;
    existing.addedToLibraryAt ??= new Date();
    if (platform && !existing.platform) {
      existing.platform = platform;
    }
    const mergedDiscs = mergeScannedDiscs(discs, existing.discs);
    existing.discs = mergedDiscs;
    if (
      !existing.selectedDiscPath ||
      !mergedDiscs.some((d) => d.path === existing.selectedDiscPath)
    ) {
      existing.selectedDiscPath = mergedDiscs[0]?.path ?? null;
    }
    existing.romSizeBytes = romSizeBytes ?? existing.romSizeBytes ?? null;
    await gamesSublevel.put(gameKey, existing);
  } else {
    await gamesSublevel.put(gameKey, {
      title: entry.data?.title ?? assets.title,
      iconUrl: assets.iconUrl,
      libraryHeroImageUrl: assets.libraryHeroImageUrl,
      logoImageUrl: assets.logoImageUrl,
      objectId,
      shop,
      remoteId: null,
      isDeleted: false,
      playTimeInMilliseconds: 0,
      lastTimePlayed: null,
      addedToLibraryAt: new Date(),
      platform,
      discs,
      selectedDiscPath: discs[0]?.path ?? null,
      romSizeBytes,
    });
  }

  AchievementWatcherManager.firstSyncWithRemoteIfNeeded(shop, objectId);
};
