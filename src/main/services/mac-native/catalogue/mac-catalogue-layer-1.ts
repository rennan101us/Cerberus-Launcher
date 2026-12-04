import type { MacNativeCatalogueItem, MacNativeDownloadOption } from "@types";
import { db } from "@main/level";
import { ExternalProviderService } from "@main/services/providers/external-provider-service";
import {
  parseAppstorrentListingHtml,
  parseTorrentMacListingHtml,
  type ParsedMacNativeCard,
} from "../mac-native-parsers";
import {
  CATALOGUE_CACHE_KEY,
  CATALOGUE_CACHE_TTL_MS,
  mergeParsedCards,
} from "./mac-catalogue-shared";
import type { CachedCatalogue } from "./mac-catalogue-shared";

export class MacNativeCatalogueServiceLayer1 {
  protected static memoryCache: CachedCatalogue | null = null;

  protected static optionsCache = new Map<
    string,
    {
      cachedAt: number;
      options: MacNativeDownloadOption[];
      summary: string | null;
    }
  >();

  protected static inflightFetch: Promise<CachedCatalogue> | null = null;

  protected static verticalCoverCache = new Map<string, string | null>();

  public static async getCatalogue(
    forceRefresh = false
  ): Promise<{ items: MacNativeCatalogueItem[]; updatedAt: number }> {
    const now = Date.now();

    if (
      !forceRefresh &&
      this.memoryCache &&
      now - this.memoryCache.updatedAt < CATALOGUE_CACHE_TTL_MS
    ) {
      return this.memoryCache;
    }

    if (!forceRefresh) {
      const persisted = (await db
        .get<string, CachedCatalogue | null>(CATALOGUE_CACHE_KEY, {
          valueEncoding: "json",
        })
        .catch(() => null)) as CachedCatalogue | null;
      if (
        persisted &&
        Array.isArray(persisted.items) &&
        persisted.items.length > 0 &&
        now - persisted.updatedAt < CATALOGUE_CACHE_TTL_MS
      ) {
        this.memoryCache = persisted;
        return persisted;
      }
    }

    if (this.inflightFetch) return this.inflightFetch;

    this.inflightFetch = (async () => {
      try {
        const providerGroups =
          await ExternalProviderService.fetchMacNativePages();
        const allCards: ParsedMacNativeCard[] = [];
        for (const group of providerGroups) {
          for (const h of group.htmls || []) {
            if (!h) continue;
            if (group.source === "appstorrent") {
              allCards.push(...parseAppstorrentListingHtml(h, group.baseUrl));
            } else {
              allCards.push(...parseTorrentMacListingHtml(h, group.baseUrl));
            }
          }
        }

        const merged = mergeParsedCards(allCards);
        const result: CachedCatalogue = {
          updatedAt: Date.now(),
          items: merged,
        };

        if (merged.length > 0) {
          this.memoryCache = result;
          await db
            .put(CATALOGUE_CACHE_KEY, result, { valueEncoding: "json" })
            .catch(() => {});
        }
        return result;
      } finally {
        this.inflightFetch = null;
      }
    })();

    return this.inflightFetch;
  }

  public static async searchLive(
    query: string
  ): Promise<MacNativeCatalogueItem[]> {
    const trimmed = query.trim();
    const { items: cached } = await this.getCatalogue(false);
    if (!trimmed) return cached;

    const q = trimmed.toLowerCase();
    const localMatches = cached.filter(
      (item) =>
        item.title.toLowerCase().includes(q) || item.normalizedTitle.includes(q)
    );

    // Delegate live search to user-imported external provider
    const providerGroups =
      await ExternalProviderService.searchMacNativePages(trimmed);
    const liveCards: ParsedMacNativeCard[] = [];
    for (const group of providerGroups) {
      for (const h of group.htmls || []) {
        if (!h) continue;
        if (group.source === "appstorrent") {
          liveCards.push(...parseAppstorrentListingHtml(h, group.baseUrl));
        } else {
          liveCards.push(...parseTorrentMacListingHtml(h, group.baseUrl));
        }
      }
    }

    if (liveCards.length === 0) return localMatches;

    const liveItems = mergeParsedCards(liveCards);

    // Merge into memory cache so opening game details works immediately
    const byId = new Map<string, MacNativeCatalogueItem>();
    for (const item of cached) byId.set(item.objectId, item);
    for (const item of liveItems) {
      const existing = byId.get(item.objectId);
      if (!existing) {
        byId.set(item.objectId, item);
      } else {
        for (const src of item.sources) {
          if (!existing.sources.some((s) => s.detailUrl === src.detailUrl)) {
            existing.sources.push(src);
          }
        }
      }
    }
    const updatedAll = Array.from(byId.values());
    if (this.memoryCache) {
      this.memoryCache = { ...this.memoryCache, items: updatedAll };
      await db
        .put(CATALOGUE_CACHE_KEY, this.memoryCache, { valueEncoding: "json" })
        .catch(() => {});
    }

    const resultIds = new Set<string>([
      ...localMatches.map((i) => i.objectId),
      ...liveItems.map((i) => i.objectId),
    ]);
    return updatedAll.filter((i) => resultIds.has(i.objectId));
  }

  public static async getItemByObjectId(
    objectId: string
  ): Promise<MacNativeCatalogueItem | null> {
    const { items } = await this.getCatalogue(false);
    return items.find((i) => i.objectId === objectId) ?? null;
  }
}
