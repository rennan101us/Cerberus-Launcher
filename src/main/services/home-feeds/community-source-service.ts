import { logger } from "@main/services/logger";
import { downloadSourcesSublevel } from "@main/level";
import { DownloadSourceStatus } from "@shared";
import type { CatalogueSearchResult, DownloadSource, GameRepack } from "@types";
import {
  cleanSkidrowReleaseTitle,
  decodeHtmlEntities,
  extractDownloadUrisFromHtml,
  extractFileSizeFromHtml,
  extractFirstImageFromHtml,
  extractSteamAppIdFromHtml,
  postMatchesGame,
  type SkidrowWpPost,
} from "./community-source-helpers";

export {
  isSkidrowCodexSource,
  isSkidrowCodexUrl,
} from "./community-source-helpers";

const SKIDROW_WP_API = "https://www.skidrowcodex.net/wp-json/wp/v2/posts";
const REQUEST_TIMEOUT_MS = 10_000;
const REPACK_CACHE_TTL_MS = 10 * 60 * 1000;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

interface CacheEntry {
  expiresAt: number;
  repacks: GameRepack[];
}

const repackCache = new Map<string, CacheEntry>();

class SkidrowCodexSourceServiceImpl {
  public async syncSource(
    source: DownloadSource,
    fetchImpl: typeof fetch = fetch
  ): Promise<DownloadSource> {
    const now = new Date().toISOString();

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const res = await fetchImpl(`${SKIDROW_WP_API}?per_page=1`, {
          method: "GET",
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "application/json",
          },
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const totalHeader = res.headers.get("x-wp-total");
        const parsedTotal = totalHeader ? Number.parseInt(totalHeader, 10) : 0;
        const downloadCount =
          Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : 1;

        const updated: DownloadSource = {
          ...source,
          name: source.name || "skidrowcodex.net",
          status: DownloadSourceStatus.Matched,
          downloadCount,
          fingerprint: source.fingerprint || "hydra:skidrowcodex.net",
          sourceKind: "hydra",
          isEnabled: source.isEnabled !== false,
          lastSyncAt: now,
          lastError: null,
        };

        await downloadSourcesSublevel.put(updated.id, updated);
        logger.info(
          `[SkidrowCodexSource] Synced ${updated.url} (${downloadCount} releases)`
        );
        return updated;
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn(
        `[SkidrowCodexSource] Sync failed for ${source.url}: ${message}`
      );
      const errored: DownloadSource = {
        ...source,
        status: DownloadSourceStatus.Failed,
        lastSyncAt: now,
        lastError: message,
      };
      await downloadSourcesSublevel.put(errored.id, errored);
      return errored;
    }
  }

  public async getRepacksForGame(
    params: {
      title: string;
      objectId?: string;
      shop?: string;
      source: DownloadSource;
    },
    fetchImpl: typeof fetch = fetch
  ): Promise<GameRepack[]> {
    const cleanQuery = params.title.trim();
    if (!cleanQuery) return [];

    const cacheKey = `${params.source.id}:${params.shop ?? ""}:${params.objectId ?? ""}:${cleanQuery.toLowerCase()}`;
    const cached = repackCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.repacks;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const url = `${SKIDROW_WP_API}?search=${encodeURIComponent(cleanQuery)}&per_page=8`;
      const res = await fetchImpl(url, {
        method: "GET",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        return [];
      }

      const posts = (await res.json()) as SkidrowWpPost[];
      if (!Array.isArray(posts)) return [];

      const repacks: GameRepack[] = [];
      for (const post of posts) {
        if (!postMatchesGame(post, cleanQuery, params.objectId, params.shop)) {
          continue;
        }

        const html = post.content?.rendered ?? "";
        const { directUris } = extractDownloadUrisFromHtml(html, post.link);
        if (directUris.length === 0) continue;

        repacks.push({
          id: `skidrow_${post.id}`,
          title: decodeHtmlEntities(post.title?.rendered ?? cleanQuery),
          fileSize: extractFileSizeFromHtml(html),
          uris: directUris,
          unavailableUris: [],
          uploadDate: post.date || null,
          downloadSourceId: params.source.id,
          downloadSourceName: params.source.name || "skidrowcodex.net",
          createdAt: post.date || new Date().toISOString(),
        });
      }

      repackCache.set(cacheKey, {
        expiresAt: Date.now() + REPACK_CACHE_TTL_MS,
        repacks,
      });

      return repacks;
    } catch (err) {
      logger.warn(
        `[SkidrowCodexSource] Failed to fetch repacks for "${cleanQuery}":`,
        err
      );
      return [];
    } finally {
      clearTimeout(timeout);
    }
  }

  public async browseCatalogue(
    params: { title?: string; page: number; pageSize: number },
    fetchImpl: typeof fetch = fetch
  ): Promise<{ edges: CatalogueSearchResult[]; count: number }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const qs = new URLSearchParams({
        per_page: String(Math.max(1, Math.min(params.pageSize, 50))),
        page: String(Math.max(1, params.page)),
      });
      const cleanTitle = params.title?.trim();
      if (cleanTitle) {
        qs.set("search", cleanTitle);
      }

      const res = await fetchImpl(`${SKIDROW_WP_API}?${qs.toString()}`, {
        method: "GET",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        return { edges: [], count: 0 };
      }

      const totalHeader = res.headers.get("x-wp-total");
      const total = totalHeader ? Number.parseInt(totalHeader, 10) : 0;
      const posts = (await res.json()) as SkidrowWpPost[];
      if (!Array.isArray(posts)) return { edges: [], count: 0 };

      const edges: CatalogueSearchResult[] = posts.map((post) => {
        const html = post.content?.rendered ?? "";
        const rawTitle = decodeHtmlEntities(post.title?.rendered ?? "Unknown");
        const clean = cleanSkidrowReleaseTitle(rawTitle) || rawTitle;
        const steamAppId = extractSteamAppIdFromHtml(html);
        const releaseYear = post.date
          ? new Date(post.date).getFullYear()
          : null;
        const libraryImageUrl = steamAppId
          ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`
          : extractFirstImageFromHtml(html);

        return {
          id: steamAppId ? `steam:${steamAppId}` : `skidrow:${post.id}`,
          objectId: steamAppId ?? `skidrow-${post.id}`,
          title: clean,
          shop: steamAppId ? "steam" : "custom",
          genres: [],
          releaseYear: Number.isFinite(releaseYear) ? releaseYear : null,
          libraryImageUrl,
          downloadSources: ["skidrowcodex.net"],
        };
      });

      return {
        edges,
        count: Number.isFinite(total) && total > 0 ? total : edges.length,
      };
    } catch (err) {
      logger.warn("[SkidrowCodexSource] browseCatalogue failed:", err);
      return { edges: [], count: 0 };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const SkidrowCodexSourceService = new SkidrowCodexSourceServiceImpl();
