import type { DownloadSource, GameRepack, PcPortCatalogueItem } from "@types";
import { getDownloadersForUri } from "@shared";
import { ExtensionRegistry } from "@main/services/extensions";
import { logger } from "@main/services/logger";
import { SourceSessionService } from "@main/services/download-sources/source-session-service";
import {
  canonicalizePostUrl,
  createPcPortEntryId,
  isExclusiveRepacksUrl,
  normalizePcPortTitle,
  parseExclusiveRepacksIndexHtml,
} from "../pc-port-parser";

export const EXTENSION_ID = "exclusive-repacks-scraper";

export interface PcPortSourceDescriptor {
  schema?: string;
  sourceType?: string;
  adapter?: string;
  name?: string;
  sourceUrl?: string;
  downloads?: Array<{
    title?: string;
    uris?: string[];
    externalUris?: string[];
    postUrl?: string;
    fileSize?: string | null;
    version?: string | null;
    coverUrl?: string | null;
    portSignals?: string[];
    uploadDate?: string;
  }>;
}

export function isPcPortSourceDescriptor(
  parsed: unknown
): parsed is PcPortSourceDescriptor {
  if (!parsed || typeof parsed !== "object") return false;
  const obj = parsed as Record<string, unknown>;
  return (
    obj.sourceType === "pc-port" ||
    obj.adapter === "exclusive-repacks" ||
    obj.schema === "cerberus-pc-port-source/v1"
  );
}

export function isPcPortSource(
  source?: Partial<DownloadSource> | null
): boolean {
  if (!source) return false;
  return (
    source.sourceKind === "pc-port" ||
    source.adapter === "exclusive-repacks" ||
    isExclusiveRepacksUrl(source.url)
  );
}

export function buildPcPortRepack(item: PcPortCatalogueItem): GameRepack {
  const uris =
    item.compatibleUris.length > 0 ? item.compatibleUris : [item.postUrl];

  return {
    id: `pcport_repack_${item.id}`,
    title: item.title,
    fileSize: item.fileSize,
    uris,
    unavailableUris: [],
    uploadDate: item.updatedAt,
    downloadSourceId: item.sourceId,
    downloadSourceName: item.sourceName,
    createdAt: item.updatedAt,
    version: item.version,
    sourcePageUrl: item.postUrl,
  };
}

export interface ScrapedPageResult {
  title: string;
  postUrl: string;
  html: string;
}

export async function scrapeIndexViaExtensionOrFetch(
  indexUrl: string,
  fetchImpl?: typeof fetch
): Promise<ScrapedPageResult[]> {
  if (!fetchImpl && ExtensionRegistry.hasExtension(EXTENSION_ID)) {
    try {
      const result = (await ExtensionRegistry.runAction(EXTENSION_ID, {
        indexUrl,
      })) as { pages?: ScrapedPageResult[] };
      if (Array.isArray(result?.pages) && result.pages.length > 0) {
        return result.pages;
      }
    } catch (err) {
      logger.warn(
        `[ExclusiveRepacks] Extension runAction failed, falling back to direct fetch:`,
        err
      );
    }
  }

  const indexRes = await SourceSessionService.fetchTextWithSessionFallback(
    indexUrl,
    {
      fetchImpl,
      timeoutMs: 25_000,
      accept: "text/html,application/xhtml+xml,*/*;q=0.8",
    }
  );
  const indexItems = parseExclusiveRepacksIndexHtml(indexRes.text, indexUrl);

  const pages: ScrapedPageResult[] = [];
  for (const item of indexItems) {
    try {
      const pageRes = await SourceSessionService.fetchTextWithSessionFallback(
        item.postUrl,
        {
          fetchImpl,
          timeoutMs: 25_000,
          accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        }
      );
      pages.push({
        title: item.title,
        postUrl: item.postUrl,
        html: pageRes.text,
      });
    } catch (err) {
      logger.warn(
        `[ExclusiveRepacks] Failed to fetch post ${item.postUrl}:`,
        err
      );
    }
  }

  return pages;
}

export function buildItemsFromDescriptorFallback(
  descriptor: PcPortSourceDescriptor,
  sourceId: string,
  sourceName: string
): PcPortCatalogueItem[] {
  const now = new Date().toISOString();
  const deduped = new Map<string, PcPortCatalogueItem>();

  for (const entry of descriptor.downloads ?? []) {
    if (!entry?.title) continue;
    const sourceHost = (() => {
      try {
        return descriptor.sourceUrl ? new URL(descriptor.sourceUrl).hostname : "";
      } catch {
        return "";
      }
    })();
    const postUrl = canonicalizePostUrl(
      entry.postUrl ||
        (sourceHost ? entry.uris?.find((u) => u.includes(sourceHost)) : undefined) ||
        `${descriptor.sourceUrl || "pc-port://entry"}#${encodeURIComponent(entry.title)}`
    );
    const id = createPcPortEntryId(postUrl);
    if (deduped.has(id)) continue;

    const allUris = Array.isArray(entry.uris) ? entry.uris : [];
    const compatibleUris = allUris.filter(
      (u) => typeof u === "string" && getDownloadersForUri(u).length > 0
    );
    const externalUris = Array.isArray(entry.externalUris)
      ? entry.externalUris
      : allUris.filter(
          (u) =>
            typeof u === "string" &&
            !compatibleUris.includes(u) &&
            (!sourceHost || !u.includes(sourceHost))
        );

    deduped.set(id, {
      id,
      postUrl,
      title: entry.title,
      rawTitle: entry.title,
      normalizedTitle: normalizePcPortTitle(entry.title),
      version: entry.version ?? null,
      fileSize: entry.fileSize ?? null,
      coverUrl: entry.coverUrl ?? null,
      compatibleUris,
      externalUris,
      portSignals: Array.isArray(entry.portSignals)
        ? entry.portSignals
        : ["PC Port"],
      sourceId,
      sourceName,
      updatedAt: entry.uploadDate || now,
    });
  }

  return Array.from(deduped.values());
}
