import type {
  TransferLibrarySummary,
  TransferSelection,
} from "../../../../../types/ipc/music.ipc.types";
import { getUnifiedUserLibrary } from "../../youtube-library-service";
import { ytMusicEngine } from "../../ytmusic-engine";
import type {
  ConnectorStatus,
  MusicSourceConnector,
  TransferPayload,
} from "./connector-types";

class YtMusicConnector implements MusicSourceConnector {
  public readonly platform = "ytmusic" as const;

  public async getStatus(): Promise<ConnectorStatus> {
    const signedIn = await ytMusicEngine.checkPersistedAuth();
    return {
      platform: "ytmusic",
      connected: signedIn,
      accountName: signedIn ? "Conta Google / YouTube Music" : undefined,
    };
  }

  public async connect(): Promise<ConnectorStatus> {
    const res = await ytMusicEngine.openGoogleLogin();
    return {
      platform: "ytmusic",
      connected: res.isSignedIn,
      accountName: res.isSignedIn ? "Conta Google / YouTube Music" : undefined,
    };
  }

  public async disconnect(): Promise<void> {
    await ytMusicEngine.signOut();
  }

  public async fetchSummary(): Promise<TransferLibrarySummary> {
    const lib = await getUnifiedUserLibrary();
    return {
      platform: "ytmusic",
      accountName: "Conta Google / YouTube Music",
      likedTracksCount: lib.tracks.length,
      albumsCount: lib.albums.length,
      artistsCount: lib.artists.length,
      playlists: lib.playlists
        .filter((p) => p.source === "ytmusic")
        .map((p) => ({
          id: p.id,
          title: p.title,
          trackCount: p.trackCount ?? p.tracks?.length ?? 0,
          artworkUrl: p.artworkUrl,
        })),
    };
  }

  public async fetchSelection(selection: TransferSelection): Promise<TransferPayload> {
    const lib = await getUnifiedUserLibrary();
    const selectedIds = new Set(selection.playlistIds ?? []);

    return {
      platform: "ytmusic",
      artists: selection.includeArtists ? lib.artists : [],
      albums: selection.includeAlbums ? lib.albums : [],
      likedTracks: selection.includeLikedTracks
        ? lib.tracks.map((t) => ({
            title: t.title,
            artist: t.artist,
            album: t.album,
            durationSec: t.durationSec,
            sourceId: t.id,
            artworkUrl: t.artworkUrl,
          }))
        : [],
      playlists: lib.playlists
        .filter((p) => selectedIds.has(p.id))
        .map((p) => ({
          sourcePlatform: "csv" as const,
          entityKind: "playlist" as const,
          title: p.title,
          artworkUrl: p.artworkUrl,
          sourceKey: `ytmusic-playlist-${p.id}`,
          sourceComplete: true,
          tracks: (p.tracks ?? []).map((t) => ({
            title: t.title,
            artist: t.artist,
            album: t.album,
            durationSec: t.durationSec,
            sourceId: t.id,
            artworkUrl: t.artworkUrl,
          })),
        })),
    };
  }
}

export const ytMusicConnector = new YtMusicConnector();
