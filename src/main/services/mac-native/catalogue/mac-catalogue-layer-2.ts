import type { MacNativeDownloadOption } from "@types";
import { logger } from "@main/services/logger";
import { parseAppstorrentDetailHtml, parseTorrentMacDetailHtml } from "../mac-native-parsers";
import { MacNativeCatalogueServiceLayer1 } from "./mac-catalogue-layer-1";
import { OPTIONS_CACHE_TTL_MS, fetchHtml } from "./mac-catalogue-shared";

export class MacNativeCatalogueServiceLayer2 extends MacNativeCatalogueServiceLayer1 {
  public static async resolveDownloadOptions(
    objectId: string,
    fallbackTitle?: string,
    refresh = false
  ): Promise<{
    options: MacNativeDownloadOption[];
    summary: string | null;
  }> {
    const cached = this.optionsCache.get(objectId);
    if (!refresh && cached && Date.now() - cached.cachedAt < OPTIONS_CACHE_TTL_MS) {
      return { options: cached.options, summary: cached.summary };
    }

    let item = await this.getItemByObjectId(objectId);
    if (!item && fallbackTitle) {
      const searched = await this.searchLive(fallbackTitle);
      item =
        searched.find((i) => i.objectId === objectId) ?? searched[0] ?? null;
    }

    if (!item) {
      return { options: [], summary: null };
    }

    const allOptions: MacNativeDownloadOption[] = [];
    let bestSummary: string | null = item.summary;

    await Promise.all(
      item.sources.map(async (src) => {
        try {
          const html = await fetchHtml(src.detailUrl);
          if (src.source === "appstorrent") {
            const parsed = parseAppstorrentDetailHtml(
              html,
              src.detailUrl,
              item!.title
            );
            allOptions.push(...parsed.options);
            if (!bestSummary && parsed.summary) bestSummary = parsed.summary;
          } else {
            const parsed = parseTorrentMacDetailHtml(
              html,
              src.detailUrl,
              item!.title
            );
            allOptions.push(...parsed.options);
            if (!bestSummary && parsed.summary) bestSummary = parsed.summary;
          }
        } catch (err) {
          logger.warn(
            `[MacNative] Failed to resolve detail page ${src.detailUrl}:`,
            err
          );
        }
      })
    );

    const priority = (o: MacNativeDownloadOption): number => {
      if (o.isTorrent) return 1;
      if (o.hoster === "Direct CDN") return 2;
      if (o.hoster === "Mail.ru Cloud") return 3;
      if (o.hoster === "MediaFire") return 4;
      if (o.hoster === "Gofile" || o.hoster === "Pixeldrain") return 5;
      return 6;
    };
    allOptions.sort((a, b) => priority(a) - priority(b));

    this.optionsCache.set(objectId, {
      cachedAt: Date.now(),
      options: allOptions,
      summary: bestSummary,
    });

    return { options: allOptions, summary: bestSummary };
  }
}
