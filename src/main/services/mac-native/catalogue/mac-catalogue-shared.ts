import axios from "axios";
import type { MacNativeCatalogueItem } from "@types";
import { buildMacNativeObjectId, type ParsedMacNativeCard } from "../mac-native-parsers";

export const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

export const CATALOGUE_CACHE_KEY = "mac_native:catalogue:v1";

export const CATALOGUE_CACHE_TTL_MS = 2 * 60 * 60 * 1000;

export const OPTIONS_CACHE_TTL_MS = 15 * 60 * 1000;

export interface CachedCatalogue {
  updatedAt: number;
  items: MacNativeCatalogueItem[];
}

export async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9,pt-BR;q=0.8",
    },
    timeout: 15000,
    responseType: "text",
  });
  return typeof res.data === "string" ? res.data : String(res.data ?? "");
}

export function mergeParsedCards(
  cards: ParsedMacNativeCard[]
): MacNativeCatalogueItem[] {
  const byKey = new Map<string, MacNativeCatalogueItem>();

  for (const card of cards) {
    const objectId = buildMacNativeObjectId(card.normalizedTitle);
    const existing = byKey.get(objectId);

    const sourceEntry = {
      source: card.source,
      sourceLabel: card.sourceLabel,
      detailUrl: card.detailUrl,
      fileSize: card.fileSize,
      version: card.version,
    };

    if (!existing) {
      byKey.set(objectId, {
        id: `mac_native:${objectId}`,
        objectId,
        title: card.title,
        normalizedTitle: card.normalizedTitle,
        version: card.version,
        coverUrl: card.coverUrl,
        iconUrl: card.iconUrl,
        summary: card.summary,
        fileSize: card.fileSize,
        publishedAt: card.publishedAt,
        sources: [sourceEntry],
      });
    } else {
      const alreadyHasDetail = existing.sources.some(
        (s) => s.detailUrl === card.detailUrl
      );
      if (!alreadyHasDetail) {
        existing.sources.push(sourceEntry);
      }
      if (!existing.coverUrl && card.coverUrl)
        existing.coverUrl = card.coverUrl;
      if (!existing.iconUrl && card.iconUrl) existing.iconUrl = card.iconUrl;
      if (!existing.fileSize && card.fileSize)
        existing.fileSize = card.fileSize;
      if (!existing.version && card.version) existing.version = card.version;
      if (!existing.summary && card.summary) existing.summary = card.summary;
      if (!existing.publishedAt && card.publishedAt) {
        existing.publishedAt = card.publishedAt;
      }
    }
  }

  return Array.from(byKey.values());
}
