import { useCallback, useEffect, useMemo, useState } from "react";
import { resolveImageSource } from "./image";

export type CoverOrientation = "vertical" | "horizontal";

export interface ResilientCoverGameInput {
  shop?: string | null;
  objectId?: string | null;
  title?: string | null;
  customCoverImageUrl?: string | null;
  coverImageUrl?: string | null;
  libraryImageUrl?: string | null;
  libraryHeroImageUrl?: string | null;
  iconUrl?: string | null;
  imageUrl?: string | null;
}

const STEAM_NUMERIC_ID_REGEX = /^\d+$/;

function normalizeUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  return trimmed;
}

function isSteamNumericAppId(
  shop: string | null | undefined,
  objectId: string | null | undefined
): objectId is string {
  return (
    shop === "steam" &&
    typeof objectId === "string" &&
    STEAM_NUMERIC_ID_REGEX.test(objectId.trim())
  );
}

const FAILED_COVER_CACHE_KEY = "cerberus:bp:failed-cover-urls:v1";
const FAILED_COVER_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FAILED_COVER_MAX_ENTRIES = 500;
const failedCoverMemoryCache = new Map<string, number>();
let failedCoverHydrated = false;

function hydrateFailedCoverCache(): void {
  if (failedCoverHydrated) return;
  failedCoverHydrated = true;
  if (typeof globalThis.localStorage === "undefined") return;
  try {
    const raw = globalThis.localStorage.getItem(FAILED_COVER_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, number>;
    const now = Date.now();
    for (const [url, expiresAt] of Object.entries(parsed)) {
      if (typeof expiresAt === "number" && expiresAt > now) {
        failedCoverMemoryCache.set(url, expiresAt);
      }
    }
  } catch {
    // Ignore corrupted storage
  }
}

function persistFailedCoverCache(): void {
  if (typeof globalThis.localStorage === "undefined") return;
  try {
    const obj: Record<string, number> = {};
    const now = Date.now();
    for (const [url, expiresAt] of failedCoverMemoryCache.entries()) {
      if (expiresAt > now) obj[url] = expiresAt;
    }
    globalThis.localStorage.setItem(FAILED_COVER_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota errors
  }
}

export function isCoverUrlFailed(url: string): boolean {
  hydrateFailedCoverCache();
  const expiresAt = failedCoverMemoryCache.get(url);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    failedCoverMemoryCache.delete(url);
    return false;
  }
  return true;
}

export function markCoverUrlFailed(url: string | null | undefined): void {
  if (!url) return;
  if (url.startsWith("local:") || url.startsWith("data:") || url.startsWith("blob:")) {
    return;
  }
  hydrateFailedCoverCache();
  if (failedCoverMemoryCache.size >= FAILED_COVER_MAX_ENTRIES) {
    const oldestKey = failedCoverMemoryCache.keys().next().value;
    if (oldestKey) failedCoverMemoryCache.delete(oldestKey);
  }
  failedCoverMemoryCache.set(url, Date.now() + FAILED_COVER_TTL_MS);
  persistFailedCoverCache();
}

export function buildResilientCoverCandidates(
  game: ResilientCoverGameInput,
  orientation: CoverOrientation
): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();

  const push = (url: string | null | undefined) => {
    const normalized = normalizeUrl(resolveImageSource(url));
    if (!normalized || seen.has(normalized) || isCoverUrlFailed(normalized)) return;
    seen.add(normalized);
    candidates.push(normalized);
  };

  const steamAppId = isSteamNumericAppId(game.shop, game.objectId)
    ? game.objectId.trim()
    : null;

  if (orientation === "vertical") {
    push(game.customCoverImageUrl);
    const rawCover = normalizeUrl(game.coverImageUrl);
    const isLikelyVerticalCover =
      Boolean(rawCover) &&
      !/\/(header|capsule_616x353|capsule_231x87|capsule_sm_120)\b/i.test(
        rawCover!
      );

    if (isLikelyVerticalCover) {
      push(rawCover);
    }

    if (steamAppId) {
      push(
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_600x900_2x.jpg`
      );
      push(
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_600x900.jpg`
      );
      push(
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/library_600x900.jpg`
      );
    }

    push(game.coverImageUrl);
    push(game.libraryImageUrl);
    push(game.imageUrl);

    if (steamAppId) {
      push(
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`
      );
      push(
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/header.jpg`
      );
    }

    push(game.libraryHeroImageUrl);
    push(game.iconUrl);
  } else {
    push(game.libraryImageUrl);
    push(game.imageUrl);

    if (steamAppId) {
      push(
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`
      );
      push(
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/capsule_616x353.jpg`
      );
      push(
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/header.jpg`
      );
    }

    push(game.coverImageUrl);
    push(game.libraryHeroImageUrl);
    push(game.iconUrl);
  }

  return candidates;
}

export function useResilientGameCover(
  game: ResilientCoverGameInput,
  orientation: CoverOrientation
) {
  const candidates = useMemo(
    () => buildResilientCoverCandidates(game, orientation),
    [
      game.shop,
      game.objectId,
      game.coverImageUrl,
      game.libraryImageUrl,
      game.libraryHeroImageUrl,
      game.iconUrl,
      game.imageUrl,
      orientation,
    ]
  );

  const candidatesKey = candidates.join("|");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [candidatesKey]);

  const currentUrl = index < candidates.length ? candidates[index] : null;

  const handleImageError = useCallback(() => {
    markCoverUrlFailed(currentUrl);
    setIndex((current) => current + 1);
  }, [currentUrl]);

  return {
    coverUrl: currentUrl,
    onImageError: handleImageError,
    hasExhausted: currentUrl === null,
  };
}
