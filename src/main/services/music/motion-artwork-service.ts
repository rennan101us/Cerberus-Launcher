import type { MusicTrack } from "../../../types/ipc/music.ipc.types";

const motionCache = new Map<string, string | null>();

function normalizeQuery(track: MusicTrack): string {
  const title = track.title
    .replace(/\s*\((official|lyric|audio|music\s*video).*?\)/gi, "")
    .trim();
  const artist = track.artist.replace(/\s*-\s*Topic$/i, "").trim();
  return `${artist} ${title}`.trim();
}

/**
 * Resolves original animated album/track cover art (HLS .m3u8 motion artwork)
 * from public Apple Music album pages when available; returns null to fall back
 * cleanly to the official static high-res cover art.
 */
export async function fetchOriginalMotionArtwork(
  track: MusicTrack
): Promise<string | null> {
  const cacheKey = `${track.artist.toLowerCase()}::${track.title.toLowerCase()}`;
  if (motionCache.has(cacheKey)) {
    return motionCache.get(cacheKey) ?? null;
  }

  try {
    const term = encodeURIComponent(normalizeQuery(track));
    const itunesRes = await fetch(
      `https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=1`
    );
    if (!itunesRes.ok) {
      motionCache.set(cacheKey, null);
      return null;
    }
    const itunesData = (await itunesRes.json()) as {
      results?: Array<{ collectionViewUrl?: string }>;
    };
    const albumUrl = itunesData.results?.[0]?.collectionViewUrl;
    if (!albumUrl) {
      motionCache.set(cacheKey, null);
      return null;
    }

    const pageRes = await fetch(albumUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    });
    if (!pageRes.ok) {
      motionCache.set(cacheKey, null);
      return null;
    }
    const html = await pageRes.text();
    const hlsMatch = html.match(
      /https:\/\/mvod\.itunes\.apple\.com\/[^"'\s\\]+\.m3u8/i
    );
    const motionUrl = hlsMatch ? hlsMatch[0].replace(/\\u002F/g, "/") : null;
    motionCache.set(cacheKey, motionUrl);
    return motionUrl;
  } catch {
    motionCache.set(cacheKey, null);
    return null;
  }
}
