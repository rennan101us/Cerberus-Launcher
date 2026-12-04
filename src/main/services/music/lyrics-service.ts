import type {
  MusicLyricLine,
  MusicLyricsResult,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";

const lyricsCache = new Map<string, MusicLyricsResult>();

function stripTimestamps(text: string): string {
  return text.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*/g, "").trim();
}

export function parseSyncedLrc(lrc: string): MusicLyricLine[] {
  const lines: MusicLyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(lrc)) !== null) {
    const min = Number(match[1]);
    const sec = Number(match[2]);
    const fracRaw = match[3] || "0";
    const frac = Number(fracRaw) / (fracRaw.length === 3 ? 1000 : 100);
    const text = stripTimestamps(match[4] || "");
    if (!text) continue;
    lines.push({
      timeSec: Number((min * 60 + sec + frac).toFixed(2)),
      text,
    });
  }
  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

function cleanTrackTitle(title: string): string {
  return title
    .replace(/\s*\((official|lyric|audio|music\s*video|hd|4k).*?\)/gi, "")
    .replace(/\s*\[(official|lyric|audio|music\s*video|hd|4k).*?\]/gi, "")
    .trim();
}

export async function fetchTrackLyrics(
  track: MusicTrack,
  nativeFallback?: () => Promise<string>
): Promise<MusicLyricsResult> {
  const cleanedTitle = cleanTrackTitle(track.title);
  const cleanedArtist = track.artist.replace(/\s*-\s*Topic$/i, "").trim();
  const cacheKey = `${track.id}:${cleanedArtist.toLowerCase()}:${cleanedTitle.toLowerCase()}`;
  const cached = lyricsCache.get(cacheKey);
  if (cached?.lines.length) return cached;

  try {
    const params = new URLSearchParams({
      track_name: cleanedTitle,
      artist_name: cleanedArtist,
    });
    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: { "User-Agent": "CerberusLauncher/0.1 (MusicHub)" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        syncedLyrics?: string;
        plainLyrics?: string;
      };
      if (data.syncedLyrics) {
        const parsed = parseSyncedLrc(data.syncedLyrics);
        if (parsed.length > 0) {
          const result: MusicLyricsResult = {
            trackId: track.id,
            synced: true,
            lines: parsed,
            plainText: data.plainLyrics,
            source: "lrclib",
          };
          lyricsCache.set(cacheKey, result);
          return result;
        }
      }
      if (data.plainLyrics) {
        const result: MusicLyricsResult = {
          trackId: track.id,
          synced: false,
          lines: data.plainLyrics
            .split("\n")
            .map(stripTimestamps)
            .filter(Boolean)
            .map((text) => ({ timeSec: 0, text })),
          plainText: data.plainLyrics,
          source: "lrclib",
        };
        lyricsCache.set(cacheKey, result);
        return result;
      }
    }
  } catch {
    // Fallback below
  }

  if (nativeFallback) {
    const fallbackText = (await nativeFallback().catch(() => "")).trim();
    if (fallbackText) {
      const result: MusicLyricsResult = {
        trackId: track.id,
        synced: false,
        lines: fallbackText
          .split("\n")
          .map(stripTimestamps)
          .filter(Boolean)
          .map((text) => ({ timeSec: 0, text })),
        plainText: fallbackText,
        source: "ytmusic",
      };
      lyricsCache.set(cacheKey, result);
      return result;
    }
  }

  const empty: MusicLyricsResult = {
    trackId: track.id,
    synced: false,
    lines: [],
    source: "none",
  };
  // Native lyrics may become available after the playback page finishes loading.
  // A transient miss must not prevent the other player from trying again.
  return empty;
}
