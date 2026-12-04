import type { MusicTrack } from "../../../types/ipc/music.ipc.types";
import { matchSourceTrack } from "./migrator/track-matcher.js";

const RESOLVED_VIDEO_CACHE = new Map<string, MusicTrack>();

function isYoutubeVideoId(id: string | undefined): boolean {
  return Boolean(id && /^[a-zA-Z0-9_-]{11}$/.test(id));
}

export async function resolveCataloguePlayback(
  track: MusicTrack,
  search: (query: string, limit: number) => Promise<MusicTrack[]>
): Promise<MusicTrack> {
  if (track.source !== "catalogue" && isYoutubeVideoId(track.id)) {
    return track;
  }

  const cacheKey =
    track.catalogueId ||
    track.id ||
    `${track.artist.toLowerCase()}::${track.title.toLowerCase()}`;
  const cached = RESOLVED_VIDEO_CACHE.get(cacheKey);
  if (cached && isYoutubeVideoId(cached.id)) {
    return {
      ...cached,
      title: track.title,
      artist: track.artist,
      album: track.album || cached.album,
      artworkUrl: track.artworkUrl || cached.artworkUrl,
    };
  }

  const queries = [
    `${track.artist} ${track.title} official audio`,
    `${track.artist} ${track.title}`,
  ];

  let matched: MusicTrack | null = null;
  let fallbackCandidate: MusicTrack | null = null;

  for (const query of queries) {
    const candidates = await search(query, 12).catch(() => []);
    if (!fallbackCandidate && candidates.length > 0) {
      fallbackCandidate =
        candidates.find((c) => isYoutubeVideoId(c.id)) ?? null;
    }
    const result = matchSourceTrack(track, candidates);
    if (result.track && isYoutubeVideoId(result.track.id)) {
      matched = result.track;
      break;
    }
  }

  const chosen = matched ?? fallbackCandidate;
  if (!chosen) {
    throw new Error("Faixa indisponível no momento.");
  }

  const resolved: MusicTrack = {
    ...chosen,
    title: track.title,
    artist: track.artist,
    album: track.album || chosen.album,
    artistId: track.artistId || chosen.artistId,
    albumId: track.albumId || chosen.albumId,
    catalogueId: track.catalogueId || track.id,
    durationSec: track.durationSec || chosen.durationSec,
    source: "ytmusic",
    artworkUrl: track.artworkUrl || chosen.artworkUrl,
  };

  RESOLVED_VIDEO_CACHE.set(cacheKey, resolved);
  return resolved;
}
