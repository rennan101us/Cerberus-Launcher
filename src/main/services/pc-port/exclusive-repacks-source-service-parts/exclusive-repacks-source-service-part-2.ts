import type { DownloadSource, GameRepack, PcPortCatalogueItem } from "@types";
import { DownloadSourceStatus } from "@shared";
import { downloadSourcesSublevel, pcPortCatalogueSublevel } from "@main/level";
import { logger } from "@main/services/logger";
import {
  CloudflareChallengeError,
  SourceSessionService,
} from "@main/services/download-sources/source-session-service";
import {
  matchesGameTitle,
  normalizeGameTitle,
} from "@main/services/download-sources/local-json-repack-matcher";
import {
  EXCLUSIVE_REPACKS_DEFAULT_INDEX_URL,
  parseExclusiveRepacksPostHtml,
} from "../pc-port-parser";
import {
  isPcPortSourceDescriptor,
  scrapeIndexViaExtensionOrFetch,
  buildItemsFromDescriptorFallback,
  isPcPortSource,
  buildPcPortRepack,
} from "./exclusive-repacks-source-service-part-1";
import type { PcPortSourceDescriptor } from "./exclusive-repacks-source-service-part-1";

export class ExclusiveRepacksSourceServiceImpl {
  public async syncSource(
    source: DownloadSource,
    options?: {
      fetchImpl?: typeof fetch;
      descriptor?: PcPortSourceDescriptor;
      persistSourceRecord?: boolean;
    }
  ): Promise<{ updatedSource: DownloadSource; items: PcPortCatalogueItem[] }> {
    const now = new Date().toISOString();
    const persistSourceRecord = options?.persistSourceRecord !== false;
    const sourceName = source.name || "Exclusive Repacks (PC-Port)";
    let indexUrl = source.sourceUrl || EXCLUSIVE_REPACKS_DEFAULT_INDEX_URL;
    let descriptor = options?.descriptor;

    try {
      if (!descriptor && source.url && source.url.endsWith(".json")) {
        try {
          const res = await SourceSessionService.fetchTextWithSessionFallback(
            source.url,
            { fetchImpl: options?.fetchImpl, timeoutMs: 25_000 }
          );
          const parsed = JSON.parse(res.text) as unknown;
          if (isPcPortSourceDescriptor(parsed)) {
            descriptor = parsed;
            if (parsed.sourceUrl) indexUrl = parsed.sourceUrl;
          }
        } catch (descErr) {
          logger.warn(
            `[PcPortSource] Could not refresh JSON descriptor ${source.url}, using ${indexUrl}:`,
            descErr
          );
        }
      } else if (source.url) {
        indexUrl = source.url;
      }

      let items: PcPortCatalogueItem[] = [];

      try {
        const pages = await scrapeIndexViaExtensionOrFetch(
          indexUrl,
          options?.fetchImpl
        );
        const deduped = new Map<string, PcPortCatalogueItem>();

        for (const page of pages) {
          const parsed = parseExclusiveRepacksPostHtml(
            page.html,
            page.postUrl,
            page.title
          );
          if (!parsed.isPcPort) continue;

          deduped.set(parsed.id, {
            id: parsed.id,
            postUrl: parsed.postUrl,
            title: parsed.title,
            rawTitle: parsed.rawTitle,
            normalizedTitle: parsed.normalizedTitle,
            version: parsed.version,
            fileSize: parsed.fileSize,
            coverUrl: parsed.coverUrl,
            compatibleUris: parsed.compatibleUris,
            externalUris: parsed.externalUris,
            portSignals: parsed.portSignals,
            sourceId: source.id,
            sourceName,
            updatedAt: now,
          });
        }

        items = Array.from(deduped.values());
      } catch (scrapeErr) {
        if (descriptor?.downloads && descriptor.downloads.length > 0) {
          items = buildItemsFromDescriptorFallback(
            descriptor,
            source.id,
            sourceName
          );
        } else {
          throw scrapeErr;
        }
      }

      // Upsert by deterministic post ID and remove stale items for this source
      const nextIds = new Set(items.map((item) => item.id));
      const existing = await pcPortCatalogueSublevel.values().all();
      for (const oldItem of existing) {
        if (oldItem.sourceId === source.id && !nextIds.has(oldItem.id)) {
          await pcPortCatalogueSublevel.del(oldItem.id);
        }
      }
      for (const item of items) {
        await pcPortCatalogueSublevel.put(item.id, item);
      }

      const updatedSource: DownloadSource = {
        ...source,
        name: sourceName,
        sourceKind: "pc-port",
        adapter: "exclusive-repacks",
        sourceUrl: indexUrl,
        status: DownloadSourceStatus.Matched,
        downloadCount: items.length,
        fingerprint: source.fingerprint || "pc-port:exclusive-repacks",
        isEnabled: source.isEnabled !== false,
        needsVerification: false,
        lastSyncAt: now,
        lastError: null,
      };

      if (persistSourceRecord) {
        await downloadSourcesSublevel.put(updatedSource.id, updatedSource);
      }

      logger.info(
        `[ExclusiveRepacks] Synced ${items.length} PC-Port entries from ${indexUrl}`
      );
      return { updatedSource, items };
    } catch (err) {
      const isCf = err instanceof CloudflareChallengeError;
      const updatedSource: DownloadSource = {
        ...source,
        name: sourceName,
        sourceKind: "pc-port",
        adapter: "exclusive-repacks",
        sourceUrl: indexUrl,
        status: DownloadSourceStatus.Failed,
        needsVerification: isCf,
        lastSyncAt: now,
        lastError: err instanceof Error ? err.message : String(err),
      };
      if (persistSourceRecord) {
        await downloadSourcesSublevel.put(updatedSource.id, updatedSource);
      }
      logger.warn(`[ExclusiveRepacks] Sync failed for ${source.url}:`, err);
      return { updatedSource, items: [] };
    }
  }

  public async removeItemsForSource(sourceId: string): Promise<void> {
    const existing = await pcPortCatalogueSublevel.values().all();
    for (const item of existing) {
      if (item.sourceId === sourceId) {
        await pcPortCatalogueSublevel.del(item.id);
      }
    }
  }

  public async clearAllItems(): Promise<void> {
    await pcPortCatalogueSublevel.clear();
  }

  public async getActiveCatalogueItems(): Promise<{
    hasActiveSource: boolean;
    items: PcPortCatalogueItem[];
  }> {
    const sources = await downloadSourcesSublevel.values().all();
    const activeSourceIds = new Set<string>();

    for (const src of sources) {
      if (src.isEnabled === false) continue;
      if (isPcPortSource(src)) {
        activeSourceIds.add(src.id);
      } else if (
        src.sourceKind === "master" &&
        src.childSources?.some((child) => child.kind === "pc-port")
      ) {
        activeSourceIds.add(src.id);
      }
    }

    if (activeSourceIds.size === 0) {
      return { hasActiveSource: false, items: [] };
    }

    const allItems = await pcPortCatalogueSublevel.values().all();
    const deduped = new Map<string, PcPortCatalogueItem>();
    for (const item of allItems) {
      if (!activeSourceIds.has(item.sourceId)) continue;
      if (!deduped.has(item.id)) {
        deduped.set(item.id, item);
      }
    }

    const items = Array.from(deduped.values()).sort((a, b) =>
      a.title.localeCompare(b.title)
    );
    return { hasActiveSource: true, items };
  }

  public async getItemById(
    objectId: string
  ): Promise<PcPortCatalogueItem | null> {
    if (!objectId?.trim()) return null;
    try {
      const item = await pcPortCatalogueSublevel.get(objectId.trim());
      return item ?? null;
    } catch {
      return null;
    }
  }

  public async getRepacksForGame(
    gameTitle: string,
    objectId?: string
  ): Promise<GameRepack[]> {
    const { hasActiveSource, items } = await this.getActiveCatalogueItems();
    if (!hasActiveSource) return [];

    if (objectId?.trim()) {
      const exact = items.find((item) => item.id === objectId.trim());
      if (exact) return [buildPcPortRepack(exact)];
    }

    const target = normalizeGameTitle(gameTitle);
    if (!target) return [];

    return items
      .filter((item) => matchesGameTitle(item.normalizedTitle, target))
      .map(buildPcPortRepack);
  }
}
