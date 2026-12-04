import type {
  MusicPlayerState,
  MusicTrack,
  MusicTrackStreamInfo,
} from "../../../types/ipc/music.ipc.types.js";
import {
  invalidateDirectAudioCache,
  resolveDirectAudioStream,
} from "./audio-stream-resolver.js";
import { resolveCataloguePlayback } from "./catalogue-playback.js";
import { musicTorrentStreamer } from "./torrent/music-torrent-streamer.js";

export type StreamSourceKind = "cache" | "direct" | "torrent";

export interface ResolvedHybridStream {
  kind: StreamSourceKind;
  streamUrl: string;
  mimeType: string;
  badge: string;
  streamInfo: MusicTrackStreamInfo;
  resolvedTrack: MusicTrack;
}

export type StatusReporter = (
  status: NonNullable<MusicPlayerState["streamStatus"]>,
  badge?: string
) => void;

type SearchFn = (query: string, limit: number) => Promise<MusicTrack[]>;

async function resolveViaDirectHttp(
  track: MusicTrack,
  searchTracks: SearchFn
): Promise<ResolvedHybridStream | null> {
  try {
    const playable = await resolveCataloguePlayback(track, searchTracks);
    if (!playable.id) return null;
    const direct = await resolveDirectAudioStream(playable.id);
    if (!direct?.url) return null;

    const kbps = Math.round((direct.bitrate || 128000) / 1000);
    return {
      kind: "direct",
      streamUrl: direct.url,
      mimeType: direct.mimeType,
      badge: `HD ${kbps}k`,
      streamInfo: {
        provider: direct.provider,
        format: "DIRECT",
        bitrateKbps: kbps,
      },
      resolvedTrack: {
        ...playable,
        source: "direct",
      },
    };
  } catch {
    return null;
  }
}

/**
 * Speed-first audio resolver:
 * 1. Local LRU disk cache (< 100ms)
 * 2. Direct proxied audio stream via youtubei.js -> yt-dlp fallback (~0.4-1.5s)
 */
export async function resolveHybridMusicStream(
  track: MusicTrack,
  searchTracks: SearchFn,
  onStatus?: StatusReporter
): Promise<ResolvedHybridStream | null> {
  onStatus?.("resolving");

  const cached = await musicTorrentStreamer.tryCachedTrack(track);
  if (cached) {
    return {
      kind: "cache",
      streamUrl: cached.streamUrl,
      mimeType: cached.mimeType,
      badge: cached.badge,
      streamInfo: cached.streamInfo,
      resolvedTrack: {
        ...track,
        source: "torrent",
        streamInfo: cached.streamInfo,
      },
    };
  }

  return resolveViaDirectHttp(track, searchTracks);
}

/**
 * Runtime failover: invalidate stale direct stream URL and re-resolve once.
 */
export async function resolveFailoverMusicStream(
  track: MusicTrack,
  failedKind: StreamSourceKind,
  searchTracks: SearchFn,
  _onStatus?: StatusReporter
): Promise<ResolvedHybridStream | null> {
  if (failedKind === "direct" && track.id) {
    invalidateDirectAudioCache(track.id);
  } else {
    musicTorrentStreamer.stopActiveSwarm();
  }
  return resolveViaDirectHttp(track, searchTracks);
}
