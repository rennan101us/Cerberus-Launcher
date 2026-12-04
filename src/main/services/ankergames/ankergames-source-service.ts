import { logger } from "@main/services/logger";
import { downloadSourcesSublevel } from "@main/level";
import { DownloadSourceStatus } from "@shared";
import type { CatalogueSearchResult, DownloadSource, GameRepack } from "@types";
import { AnkerGamesAuthService } from "./ankergames-auth-service";
import {
  normalizeAnkerTitle,
  parseAnkerGamePageHtml,
  parseAnkerSearchHtml,
} from "./ankergames-source-helpers";

export {
  compareGameVersions,
  isAnkerGamesSource,
  isAnkerGamesUrl,
  parseAnkerVersion,
} from "./ankergames-source-helpers";

const ANKER_BASE_URL = "https://ankergames.net";
const REPACK_CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEntry {
  expiresAt: number;
  repacks: GameRepack[];
}

const repackCache = new Map<string, CacheEntry>();

class AnkerGamesSourceServiceImpl {
  public async syncSource(source: DownloadSource): Promise<DownloadSource> {
    const now = new Date().toISOString();
    const auth = await AnkerGamesAuthService.getAuthStatus();

    if (!auth.connected) {
      const updated: DownloadSource = {
        ...source,
        name: source.name || "ankergames.net",
        status: DownloadSourceStatus.Matched,
        downloadCount: source.downloadCount || 0,
        fingerprint: source.fingerprint || "hydra:ankergames.net",
        sourceKind: "hydra",
        isEnabled: source.isEnabled !== false,
        lastSyncAt: now,
        lastError: "Conecte sua conta AnkerGames para habilitar downloads diretos/torrent.",
      };
      await downloadSourcesSublevel.put(updated.id, updated);
      return updated;
    }

    const res = await AnkerGamesAuthService.fetchWithSession(ANKER_BASE_URL);
    if (!res.ok) {
      const updated: DownloadSource = {
        ...source,
        name: source.name || "ankergames.net",
        status: res.needsReauth
          ? DownloadSourceStatus.Matched
          : DownloadSourceStatus.Failed,
        lastSyncAt: now,
        lastError: res.needsReauth
          ? "Sessão AnkerGames expirada — clique em Reconectar."
          : `HTTP ${res.status || "timeout"}`,
      };
      await downloadSourcesSublevel.put(updated.id, updated);
      return updated;
    }

    const items = parseAnkerSearchHtml(res.html);
    const updated: DownloadSource = {
      ...source,
      name: source.name || "ankergames.net",
      status: DownloadSourceStatus.Matched,
      downloadCount: Math.max(items.length, source.downloadCount || 1),
      fingerprint: source.fingerprint || "hydra:ankergames.net",
      sourceKind: "hydra",
      isEnabled: source.isEnabled !== false,
      lastSyncAt: now,
      lastError: null,
    };

    await downloadSourcesSublevel.put(updated.id, updated);
    logger.info(`[AnkerGamesSource] Synced ${updated.url} (${updated.downloadCount} items)`);
    return updated;
  }

  public async getRepacksForGame(params: {
    title: string;
    source: DownloadSource;
  }): Promise<GameRepack[]> {
    const cleanQuery = params.title.trim();
    if (!cleanQuery) return [];

    const cacheKey = `${params.source.id}:${cleanQuery.toLowerCase()}`;
    const cached = repackCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.repacks;
    }

    const auth = await AnkerGamesAuthService.getAuthStatus();
    if (!auth.connected) {
      return [];
    }

    const searchUrl = `${ANKER_BASE_URL}/search?q=${encodeURIComponent(cleanQuery)}`;
    const searchRes = await AnkerGamesAuthService.fetchWithSession(searchUrl);
    if (!searchRes.ok) {
      return [];
    }

    const normalizedQuery = normalizeAnkerTitle(cleanQuery);
    const matches = parseAnkerSearchHtml(searchRes.html)
      .filter((item) => {
        const norm = normalizeAnkerTitle(item.title);
        return norm === normalizedQuery || norm.includes(normalizedQuery);
      })
      .slice(0, 3);

    const repacks: GameRepack[] = [];
    for (const item of matches) {
      const pageRes = await AnkerGamesAuthService.fetchWithSession(item.url);
      if (!pageRes.ok) continue;

      const parsed = parseAnkerGamePageHtml(pageRes.html, item.url, item.title);
      if (parsed.uris.length === 0) continue;

      repacks.push({
        id: `anker_${Buffer.from(item.url).toString("base64url").slice(0, 16)}`,
        title: parsed.version
          ? `${parsed.title} (${parsed.version})`
          : parsed.title,
        fileSize: parsed.fileSize,
        uris: parsed.uris,
        unavailableUris: [],
        uploadDate: new Date().toISOString(),
        downloadSourceId: params.source.id,
        downloadSourceName: params.source.name || "ankergames.net",
        createdAt: new Date().toISOString(),
        version: parsed.version,
        sourcePageUrl: item.url,
      });
    }

    repackCache.set(cacheKey, {
      expiresAt: Date.now() + REPACK_CACHE_TTL_MS,
      repacks,
    });

    return repacks;
  }

  public async getLatestVersionForUrl(
    pageUrl: string
  ): Promise<{ version: string | null; needsReauth: boolean }> {
    const res = await AnkerGamesAuthService.fetchWithSession(pageUrl);
    if (!res.ok) {
      return { version: null, needsReauth: res.needsReauth };
    }
    const parsed = parseAnkerGamePageHtml(res.html, pageUrl, "");
    return { version: parsed.version, needsReauth: false };
  }

  public async browseCatalogue(params: {
    title?: string;
    page: number;
    pageSize: number;
  }): Promise<{ edges: CatalogueSearchResult[]; count: number }> {
    const auth = await AnkerGamesAuthService.getAuthStatus();
    if (!auth.connected) {
      return { edges: [], count: 0 };
    }

    const cleanTitle = params.title?.trim();
    const url = cleanTitle
      ? `${ANKER_BASE_URL}/search?q=${encodeURIComponent(cleanTitle)}`
      : `${ANKER_BASE_URL}/?page=${Math.max(1, params.page)}`;

    const res = await AnkerGamesAuthService.fetchWithSession(url);
    if (!res.ok) {
      return { edges: [], count: 0 };
    }

    const items = parseAnkerSearchHtml(res.html);
    const sliced = items.slice(0, Math.max(1, params.pageSize));
    const edges: CatalogueSearchResult[] = sliced.map((item) => {
      const slug =
        item.url.split("/game/")[1]?.replace(/\/+$/, "") ||
        Buffer.from(item.url).toString("base64url").slice(0, 16);
      return {
        id: `anker:${slug}`,
        objectId: `anker-${slug}`,
        title: item.title,
        shop: "custom",
        genres: [],
        releaseYear: null,
        libraryImageUrl: null,
        downloadSources: ["ankergames.net"],
      };
    });

    return { edges, count: items.length };
  }
}

export const AnkerGamesSourceService = new AnkerGamesSourceServiceImpl();
