import type { TrackSearchQuery } from "./audio-torrent-types.js";

const PREDB_CACHE = new Map<
  string,
  { expiresAt: number; releases: string[] }
>();
const PREDB_TTL_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 3500;

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function normalizeKey(q: TrackSearchQuery): string {
  return `${q.artist}|${q.album || ""}|${q.title}`.toLowerCase().trim();
}

function cleanReleaseToQuery(release: string): string {
  return release
    .replace(/-[A-Za-z0-9_]+$/, "")
    .replace(/[._-]+/g, " ")
    .replace(/\b(web|flac|mp3|cd|vinyl|24bit|320|v0|retail|proper)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function queryPreDbEu(
  term: string,
  fetcher: typeof fetch
): Promise<string[]> {
  try {
    const url = `https://predb.eu/api/v1/?q=${encodeURIComponent(term)}&cat=MP3,FLAC`;
    const res = await fetcher(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{ name?: string; release?: string }>;
    };
    const rows = Array.isArray(data?.data) ? data.data : [];
    return rows
      .map((r) => (r.name || r.release || "").trim())
      .filter(Boolean)
      .slice(0, 4);
  } catch {
    return [];
  }
}

async function queryNfoDb(
  term: string,
  fetcher: typeof fetch
): Promise<string[]> {
  try {
    const url = `https://www.nfodb.net/search.php?q=${encodeURIComponent(term)}`;
    const res = await fetcher(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const matches = Array.from(
      html.matchAll(
        /([A-Za-z0-9_]+-[A-Za-z0-9_.-]+-(?:19|20)\d{2}-[A-Za-z0-9_]+)/g
      )
    );
    const unique = new Set<string>();
    for (const m of matches) {
      if (m[1] && m[1].length >= 12 && m[1].length <= 120) {
        unique.add(m[1]);
        if (unique.size >= 4) break;
      }
    }
    return Array.from(unique);
  } catch {
    return [];
  }
}

/**
 * Queries PreDB.eu and NFO DB in parallel to discover canonical scene release names
 * that boost public audio torrent indexer match rates.
 */
export async function enrichWithSceneReleases(
  query: TrackSearchQuery,
  fetcher: typeof fetch = fetch
): Promise<string[]> {
  const key = normalizeKey(query);
  const cached = PREDB_CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.releases;
  }

  const term = query.album
    ? `${query.artist} ${query.album}`.trim()
    : `${query.artist} ${query.title}`.trim();
  if (!term) return [];

  const [predb, nfodb] = await Promise.all([
    queryPreDbEu(term, fetcher),
    queryNfoDb(term, fetcher),
  ]);

  const combined = Array.from(new Set([...predb, ...nfodb]))
    .map(cleanReleaseToQuery)
    .filter((s) => s.length >= 4)
    .slice(0, 4);

  PREDB_CACHE.set(key, {
    expiresAt: Date.now() + PREDB_TTL_MS,
    releases: combined,
  });
  return combined;
}
