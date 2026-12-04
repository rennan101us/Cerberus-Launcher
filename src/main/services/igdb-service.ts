import { db } from "@main/level";
import { IgdbServiceLayer1 } from "./igdb-service-parts/igdb-service-layer-1";
import { IGDB_PLATFORM_IDS, IGDB_GAME_CACHE_PREFIX, GAME_CACHE_TTL_MS, NEGATIVE_CACHE_TTL_MS, normalizeTitle, titleSimilarityScore, mapRawIgdbGame } from "./igdb-service-parts/igdb-service-shared";
import type { RawIgdbGame, IgdbEnrichedGameDetails, CachedIgdbEntry } from "./igdb-service-parts/igdb-service-shared";
export * from "./igdb-service-parts/igdb-service-shared";

export class IgdbService extends IgdbServiceLayer1 {
  public static async clearCache(): Promise<void> {
    this.memoryCache.clear();
    try {
      for await (const key of db.keys({
        gte: IGDB_GAME_CACHE_PREFIX,
        lte: `${IGDB_GAME_CACHE_PREFIX}\xff`,
      })) {
        await db.del(key).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  public static async fetchGameDetailsByTitle(
    title: string,
    targetHint: "switch1" | "switch2" | "mac_native" | "any" = "any"
  ): Promise<IgdbEnrichedGameDetails | null> {
    const cleanQuery = title
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/\s*\[[^\]]*\]\s*/g, " ")
      .replace(/\s+v?\d+(?:\.\d+)+\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanQuery || cleanQuery.length < 2) return null;

    const cacheKey = `${targetHint}:${normalizeTitle(cleanQuery)}`;
    const now = Date.now();

    const mem = this.memoryCache.get(cacheKey);
    if (mem) {
      const ttl = mem.data ? GAME_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
      if (now - mem.cachedAt < ttl) return mem.data;
    }

    const persisted = (await db
      .get<
        string,
        CachedIgdbEntry | null
      >(`${IGDB_GAME_CACHE_PREFIX}${cacheKey}`, { valueEncoding: "json" })
      .catch(() => null)) as CachedIgdbEntry | null;

    if (persisted) {
      const ttl = persisted.data ? GAME_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
      if (now - persisted.cachedAt < ttl) {
        this.memoryCache.set(cacheKey, persisted);
        return persisted.data;
      }
    }

    const inflight = this.pendingRequests.get(cacheKey);
    if (inflight) return inflight;

    const promise = (async (): Promise<IgdbEnrichedGameDetails | null> => {
      try {
        const escaped = cleanQuery.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        const fields = [
          "id",
          "name",
          "summary",
          "storyline",
          "first_release_date",
          "aggregated_rating",
          "rating",
          "platforms",
          "cover.image_id",
          "artworks.image_id",
          "artworks.width",
          "artworks.height",
          "screenshots.image_id",
          "screenshots.width",
          "screenshots.height",
          "videos.name",
          "videos.video_id",
          "genres.name",
          "involved_companies.developer",
          "involved_companies.publisher",
          "involved_companies.company.name",
          "language_supports.language.name",
          "language_supports.language_support_type.name",
          "similar_games.name",
          "similar_games.cover.image_id",
          "similar_games.platforms",
        ].join(",");

        let preferredPlatforms: number[] = [];
        if (targetHint === "switch2") {
          preferredPlatforms = [
            IGDB_PLATFORM_IDS.SWITCH_2,
            IGDB_PLATFORM_IDS.SWITCH_1,
          ];
        } else if (targetHint === "switch1") {
          preferredPlatforms = [
            IGDB_PLATFORM_IDS.SWITCH_1,
            IGDB_PLATFORM_IDS.SWITCH_2,
          ];
        } else if (targetHint === "mac_native") {
          preferredPlatforms = [IGDB_PLATFORM_IDS.MAC, IGDB_PLATFORM_IDS.PC];
        }

        // First try searching with platform filter for higher accuracy
        let candidates: RawIgdbGame[] = [];
        if (preferredPlatforms.length > 0) {
          const filteredQuery = `search "${escaped}"; fields ${fields}; where platforms = (${preferredPlatforms.join(",")}); limit 10;`;
          candidates =
            (await this.postIgdb<RawIgdbGame[]>("games", filteredQuery)) ?? [];
        }

        // Fallback to unfiltered search if platform-filtered returned empty
        if (candidates.length === 0) {
          const broadQuery = `search "${escaped}"; fields ${fields}; limit 10;`;
          candidates =
            (await this.postIgdb<RawIgdbGame[]>("games", broadQuery)) ?? [];
        }

        if (candidates.length === 0) {
          const entry: CachedIgdbEntry = { cachedAt: Date.now(), data: null };
          this.memoryCache.set(cacheKey, entry);
          await db
            .put(`${IGDB_GAME_CACHE_PREFIX}${cacheKey}`, entry, {
              valueEncoding: "json",
            })
            .catch(() => {});
          return null;
        }

        const primaryPlatformId = preferredPlatforms[0];
        let best: RawIgdbGame | null = null;
        let bestScore = -1;

        for (const cand of candidates) {
          let score = titleSimilarityScore(cleanQuery, cand.name);
          if (score < 48) continue;

          if (
            primaryPlatformId &&
            Array.isArray(cand.platforms) &&
            cand.platforms.includes(primaryPlatformId)
          ) {
            score += 18;
          } else if (
            preferredPlatforms.some((pid) => cand.platforms?.includes(pid))
          ) {
            score += 10;
          }

          if (cand.cover?.image_id) score += 5;
          if ((cand.artworks?.length ?? 0) > 0) score += 4;
          if ((cand.videos?.length ?? 0) > 0) score += 3;
          if ((cand.screenshots?.length ?? 0) > 0) score += 3;

          if (score > bestScore) {
            bestScore = score;
            best = cand;
          }
        }

        const mapped = best ? mapRawIgdbGame(best) : null;
        const entry: CachedIgdbEntry = { cachedAt: Date.now(), data: mapped };
        this.memoryCache.set(cacheKey, entry);
        await db
          .put(`${IGDB_GAME_CACHE_PREFIX}${cacheKey}`, entry, {
            valueEncoding: "json",
          })
          .catch(() => {});
        return mapped;
      } finally {
        this.pendingRequests.delete(cacheKey);
      }
    })();

    this.pendingRequests.set(cacheKey, promise);
    return promise;
  }
}
