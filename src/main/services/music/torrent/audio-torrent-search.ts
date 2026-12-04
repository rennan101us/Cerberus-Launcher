import {
  isSuspiciousNonAudioRelease,
  type AudioFormatHint,
  type AudioIndexerAdapter,
  type AudioTorrentCandidate,
  type TrackSearchQuery,
} from "./audio-torrent-types.js";
import { enrichWithSceneReleases } from "./predb-enrichment.js";

const INDEXER_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_REASONABLE_ALBUM_BYTES = 8 * 1024 * 1024 * 1024; // 8 GB

const failedUntil = new Map<string, number>();

const FORMAT_WEIGHT: Record<AudioFormatHint, number> = {
  FLAC: 35,
  WAV: 28,
  M4A: 22,
  MP3: 20,
  OPUS: 18,
  OGG: 16,
  UNKNOWN: 8,
};

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function tokenOverlapScore(query: TrackSearchQuery, title: string): number {
  const titleNorm = normalizeTokens(title);
  if (titleNorm.length === 0) return 0;
  const titleSet = new Set(titleNorm);

  const artistTokens = normalizeTokens(query.artist);
  const albumTokens = query.album ? normalizeTokens(query.album) : [];
  const trackTokens = normalizeTokens(query.title);

  const countHits = (tokens: string[]) =>
    tokens.reduce((acc, tok) => acc + (titleSet.has(tok) ? 1 : 0), 0);

  const artistRatio = artistTokens.length
    ? countHits(artistTokens) / artistTokens.length
    : 0;
  const albumRatio = albumTokens.length
    ? countHits(albumTokens) / albumTokens.length
    : 0;
  const trackRatio = trackTokens.length
    ? countHits(trackTokens) / trackTokens.length
    : 0;

  if (artistTokens.length > 0 && artistRatio === 0) return -40;
  return Math.round(artistRatio * 45 + Math.max(albumRatio, trackRatio) * 55);
}

export function scoreAudioCandidate(
  query: TrackSearchQuery,
  cand: AudioTorrentCandidate
): number {
  if (cand.seeders <= 0) return -1000;
  if (isSuspiciousNonAudioRelease(cand.title)) return -1000;
  if (cand.sizeBytes > MAX_REASONABLE_ALBUM_BYTES) return -500;

  const relevance = tokenOverlapScore(query, cand.title);
  const formatScore = FORMAT_WEIGHT[cand.formatHint] ?? 8;
  const bitrateBonus = cand.bitrateKbps && cand.bitrateKbps >= 320 ? 10 : 0;
  const seederScore = Math.min(
    60,
    Math.round(Math.log2(cand.seeders + 1) * 12)
  );

  return relevance + formatScore + bitrateBonus + seederScore;
}

export function resetIndexerCircuitBreakers(): void {
  failedUntil.clear();
}

async function runIndexerSafe(
  indexer: AudioIndexerAdapter,
  queryStr: string,
  fetcher: typeof fetch
): Promise<AudioTorrentCandidate[]> {
  const blockedUntil = failedUntil.get(indexer.id) ?? 0;
  if (blockedUntil > Date.now()) return [];
  try {
    const results = await indexer.search(queryStr, fetcher);
    return results.filter(
      (c) => c.seeders > 0 && !isSuspiciousNonAudioRelease(c.title)
    );
  } catch {
    failedUntil.set(indexer.id, Date.now() + INDEXER_COOLDOWN_MS);
    return [];
  }
}

function buildSearchTerms(query: TrackSearchQuery): string[] {
  const terms: string[] = [];
  const artist = query.artist.trim();
  const album = query.album?.trim();
  const title = query.title.trim();

  if (artist && album) terms.push(`${artist} ${album}`);
  if (artist && title) terms.push(`${artist} ${title}`);
  if (terms.length === 0 && title) terms.push(title);
  return Array.from(new Set(terms));
}

export interface FmhySearchOptions {
  indexers?: AudioIndexerAdapter[];
  fetcher?: typeof fetch;
  enablePreDb?: boolean;
  maxResults?: number;
}

/**
 * Cascading search across FMHY public general + specialized audio torrent indexers.
 * Always falls back to the next indexer if the previous fails or returns weak/zero results.
 */
export async function searchAudioTorrents(
  query: TrackSearchQuery,
  options: FmhySearchOptions = {}
): Promise<AudioTorrentCandidate[]> {
  const fetcher = options.fetcher ?? fetch;
  const maxResults = options.maxResults ?? 8;
  const terms = buildSearchTerms(query);
  const primaryTerm = terms[0];
  if (!primaryTerm) return [];

  const byHash = new Map<string, AudioTorrentCandidate>();
  const addCandidates = (list: AudioTorrentCandidate[]) => {
    for (const c of list) {
      const existing = byHash.get(c.infoHash);
      if (!existing || c.seeders > existing.seeders) {
        byHash.set(c.infoHash, c);
      }
    }
  };

  if (!options.indexers) {
    const { ExternalProviderService } = await import(
      "../../providers/external-provider-service.js"
    );
    const providerHits = await ExternalProviderService.searchAudioTorrents(
      primaryTerm,
      (query as { genre?: string }).genre
    );
    addCandidates(providerHits as AudioTorrentCandidate[]);
    if (terms[1] && byHash.size < 3) {
      const secondaryHits = await ExternalProviderService.searchAudioTorrents(
        terms[1],
        (query as { genre?: string }).genre
      );
      addCandidates(secondaryHits as AudioTorrentCandidate[]);
    }
    return Array.from(byHash.values())
      .map((cand) => ({ cand, score: scoreAudioCandidate(query, cand) }))
      .filter((entry) => entry.score > 10)
      .sort((a, b) => b.score - a.score)
      .slice(0, maxResults)
      .map((entry) => entry.cand);
  }

  const allIndexers = options.indexers;

  // Phase 1: Cascading general public indexers in small parallel batches
  const general = allIndexers.filter((i) => i.tier === "general");
  for (let i = 0; i < general.length; i += 2) {
    const batch = general.slice(i, i + 2);
    const settled = await Promise.all(
      batch.map((idx) => runIndexerSafe(idx, primaryTerm, fetcher))
    );
    for (const list of settled) addCandidates(list);

    const bestSoFar = Array.from(byHash.values()).some(
      (c) => scoreAudioCandidate(query, c) >= 95 && c.seeders >= 3
    );
    if (bestSoFar) break;
  }

  // Phase 2: Secondary term (track title if album was primary) if weak hits
  if (terms[1] && byHash.size < 3) {
    for (const idx of general.slice(0, 3)) {
      const list = await runIndexerSafe(idx, terms[1], fetcher);
      addCandidates(list);
      if (byHash.size >= 4) break;
    }
  }

  // Phase 3: Specialized FMHY indexers + PreDB/NFO DB enrichment fallback
  if (byHash.size < 2) {
    const specialized = allIndexers.filter((i) => i.tier === "specialized");
    const specResults = await Promise.all(
      specialized.map((idx) => runIndexerSafe(idx, primaryTerm, fetcher))
    );
    for (const list of specResults) addCandidates(list);

    if (byHash.size === 0 && options.enablePreDb !== false) {
      const sceneTerms = await enrichWithSceneReleases(query, fetcher);
      for (const sceneTerm of sceneTerms.slice(0, 2)) {
        const list = await runIndexerSafe(
          general[0] ?? allIndexers[0],
          sceneTerm,
          fetcher
        );
        addCandidates(list);
        if (byHash.size > 0) break;
      }
    }
  }

  return Array.from(byHash.values())
    .map((cand) => ({ cand, score: scoreAudioCandidate(query, cand) }))
    .filter((entry) => entry.score > 10)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map((entry) => entry.cand);
}

export const searchFmhyAudioTorrents = searchAudioTorrents;
