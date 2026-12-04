import type { DownloadSource, GameRepack } from "@types";
import { SourceSessionService } from "./source-session-service.js";
import { resolveEffectiveHydraSources } from "./master-manifest-helpers.js";

interface RawJsonDownloadEntry {
  title?: unknown;
  uris?: unknown;
  uploadDate?: unknown;
  fileSize?: unknown;
}

interface CachedJsonSourceData {
  fetchedAt: number;
  downloads: Array<{
    title: string;
    normalizedTitle: string;
    uris: string[];
    uploadDate: string;
    fileSize: string;
  }>;
}

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const FETCH_TIMEOUT_MS = 60_000;
const sourceCache = new Map<string, CachedJsonSourceData>();

export function normalizeGameTitle(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchesGameTitle(
  candidateNormalized: string,
  targetNormalized: string
): boolean {
  if (!targetNormalized || !candidateNormalized) return false;
  if (candidateNormalized.includes(targetNormalized)) return true;

  const targetTokens = targetNormalized
    .split(" ")
    .filter((token) => token.length >= 2);
  if (targetTokens.length === 0) return false;

  const candidateTokens = new Set(candidateNormalized.split(" "));
  return targetTokens.every((token) => candidateTokens.has(token));
}

async function loadSourceDownloads(
  url: string,
  fetchImpl?: typeof fetch
): Promise<CachedJsonSourceData["downloads"]> {
  const cached = sourceCache.get(url);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.downloads;
  }

  try {
    const { text } = await SourceSessionService.fetchTextWithSessionFallback(
      url,
      {
        fetchImpl,
        timeoutMs: FETCH_TIMEOUT_MS,
        accept: "application/json, text/plain, */*",
      }
    );

    const parsed = JSON.parse(text) as { downloads?: unknown };
    if (!parsed || !Array.isArray(parsed.downloads)) return [];

    const downloads: CachedJsonSourceData["downloads"] = [];
    for (const entry of parsed.downloads as RawJsonDownloadEntry[]) {
      if (typeof entry?.title !== "string" || !Array.isArray(entry.uris)) {
        continue;
      }
      const uris = entry.uris.filter(
        (u): u is string => typeof u === "string" && u.trim().length > 0
      );
      if (uris.length === 0) continue;

      downloads.push({
        title: entry.title,
        normalizedTitle: normalizeGameTitle(entry.title),
        uris,
        uploadDate:
          typeof entry.uploadDate === "string"
            ? entry.uploadDate
            : new Date().toISOString(),
        fileSize: typeof entry.fileSize === "string" ? entry.fileSize : "N/A",
      });
    }

    sourceCache.set(url, { fetchedAt: Date.now(), downloads });
    return downloads;
  } catch {
    return cached?.downloads ?? [];
  }
}

export function clearLocalJsonRepackCache(): void {
  sourceCache.clear();
}

export async function matchLocalJsonSourcesForGame(
  sources: DownloadSource[],
  gameTitle: string,
  fetchImpl?: typeof fetch
): Promise<GameRepack[]> {
  const targetNormalized = normalizeGameTitle(gameTitle);
  if (!targetNormalized) return [];

  const jsonSources = resolveEffectiveHydraSources(sources);

  const results: GameRepack[] = [];

  await Promise.all(
    jsonSources.map(async (source) => {
      const downloads = await loadSourceDownloads(source.url, fetchImpl);
      let matchedForSource = 0;

      for (const item of downloads) {
        if (!matchesGameTitle(item.normalizedTitle, targetNormalized)) {
          continue;
        }
        results.push({
          id: `${source.id}:${matchedForSource}`,
          title: item.title,
          uris: item.uris,
          unavailableUris: [],
          fileSize: item.fileSize,
          uploadDate: item.uploadDate,
          repacker: source.name,
          downloadSourceId: source.id,
          downloadSourceName: source.name,
          createdAt: item.uploadDate,
          ...(source.fingerprint ? { fingerprint: source.fingerprint } : {}),
        } as GameRepack);

        matchedForSource++;
        if (matchedForSource >= 25) break;
      }
    })
  );

  return results;
}
