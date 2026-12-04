import type {
  MusicMigrationProgress,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";
import type { ParsedSourcePlaylist, ParsedSourceTrack } from "./source-parsers";
import {
  extractPrimaryArtist,
  matchSourceTrack,
  normalizeUnicode,
  stripBenignTitleTags,
} from "./track-matcher.js";

export interface MigrationRunnerOptions {
  fallbackSearch?: (query: string, limit: number) => Promise<MusicTrack[]>;
  concurrency?: number;
  lazyCatalogueFallback?: boolean;
}

function cacheKeyFor(item: ParsedSourceTrack): string {
  if (item.isrc) return `isrc:${item.isrc.toUpperCase()}`;
  return `${normalizeUnicode(extractPrimaryArtist(item.artist))}::${normalizeUnicode(stripBenignTitleTags(item.title))}`;
}

async function searchWithRetry(
  fn: (query: string, limit: number) => Promise<MusicTrack[]>,
  query: string,
  limit: number
): Promise<MusicTrack[]> {
  try {
    return await fn(query, limit);
  } catch {
    await new Promise((r) => setTimeout(r, 250));
    return fn(query, limit);
  }
}

async function resolveSingleTrack(
  item: ParsedSourceTrack,
  search: (query: string, limit: number) => Promise<MusicTrack[]>,
  fallbackSearch?: (query: string, limit: number) => Promise<MusicTrack[]>
): Promise<{ track?: MusicTrack; reason?: string }> {
  const primaryArtist = extractPrimaryArtist(item.artist);
  const cleanTitle = stripBenignTitleTags(item.title) || item.title;
  const queries: string[] = [];

  if (item.isrc) queries.push(item.isrc);
  const mainQuery = `${primaryArtist} ${cleanTitle}`.trim();
  if (mainQuery) queries.push(mainQuery);
  const fullQuery = `${item.artist} ${item.title}`.trim();
  if (fullQuery && fullQuery !== mainQuery) queries.push(fullQuery);

  let lastReason: string | undefined;

  for (const query of queries) {
    const candidates = await searchWithRetry(search, query, 10);
    const result = matchSourceTrack(item, candidates);
    if (result.track) return result;
    lastReason = result.reason;
  }

  if (fallbackSearch && mainQuery) {
    const fallbackCandidates = await searchWithRetry(
      fallbackSearch,
      mainQuery,
      8
    );
    const fallbackResult = matchSourceTrack(item, fallbackCandidates);
    if (fallbackResult.track) return fallbackResult;
    lastReason = fallbackResult.reason ?? lastReason;
  }

  return { reason: lastReason };
}

export async function resolveMigration(
  source: ParsedSourcePlaylist,
  progress: MusicMigrationProgress,
  search: (query: string, limit: number) => Promise<MusicTrack[]>,
  notify: () => void,
  options?: MigrationRunnerOptions
): Promise<MusicTrack[]> {
  const ordered: Array<MusicTrack | undefined> = new Array(
    source.tracks.length
  );
  const matchCache = new Map<string, MusicTrack>();
  let cursor = 0;

  const worker = async () => {
    while (cursor < source.tracks.length) {
      const index = cursor++;
      const item = source.tracks[index];
      const key = cacheKeyFor(item);
      let reason: string | undefined;

      try {
        const cached = matchCache.get(key);
        const result = cached
          ? { track: cached }
          : await resolveSingleTrack(item, search, options?.fallbackSearch);

        reason = result.reason;
        if (result.track) {
          matchCache.set(key, result.track);
          ordered[index] = {
            ...result.track,
            title: item.title,
            artist: item.artist || result.track.artist,
            album: item.album || result.track.album,
            artworkUrl: item.artworkUrl || result.track.artworkUrl,
          };
          progress.matchedCount++;
        } else if (options?.lazyCatalogueFallback) {
          ordered[index] = {
            id: item.sourceId || `catalogue-${index}-${Date.now()}`,
            title: item.title,
            artist: item.artist,
            album: item.album,
            durationSec: item.durationSec ?? 0,
            artworkUrl: item.artworkUrl || "",
            source: "catalogue",
          };
          progress.matchedCount++;
        }
      } catch {
        reason = "Falha temporária ao consultar o catálogo. Tente novamente.";
      }

      if (!ordered[index]) {
        progress.unmatched.push({
          title: item.title,
          artist: item.artist,
          position: index + 1,
          reason,
        });
      }
      progress.resolved++;
      progress.unmatched.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      notify();
    }
  };

  const concurrency = Math.min(
    options?.concurrency ?? 3,
    Math.max(1, source.tracks.length)
  );
  await Promise.all(Array.from({ length: concurrency }, worker));
  return ordered.filter((track): track is MusicTrack => Boolean(track));
}
