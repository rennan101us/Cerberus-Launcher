import { BrowserWindow, session } from "electron";
import type {
  MusicAlbum,
  MusicArtist,
  TransferLibrarySummary,
  TransferSelection,
} from "../../../../../types/ipc/music.ipc.types";
import type { ParsedSourcePlaylist, ParsedSourceTrack } from "../source-parsers";
import type {
  ConnectorStatus,
  MusicSourceConnector,
  TransferPayload,
} from "./connector-types";

const SPOTIFY_PARTITION = "persist:cerberus-spotify-transfer";
const SPOTIFY_API = "https://api.spotify.com/v1";

interface SpotifyTrackObj {
  id?: string;
  name?: string;
  duration_ms?: number;
  external_ids?: { isrc?: string };
  artists?: Array<{ name?: string }>;
  album?: {
    name?: string;
    images?: Array<{ url?: string }>;
  };
}

function mapSpotifyTrack(t: SpotifyTrackObj | null | undefined): ParsedSourceTrack | null {
  if (!t?.name) return null;
  const artists = (t.artists ?? []).map((a) => a.name || "").filter(Boolean);
  return {
    title: t.name,
    artist: artists.join(", "),
    artists,
    album: t.album?.name,
    durationSec: typeof t.duration_ms === "number" ? Math.round(t.duration_ms / 1000) : undefined,
    sourceId: t.id,
    isrc: t.external_ids?.isrc,
    artworkUrl: t.album?.images?.[0]?.url || "",
  };
}

class SpotifyConnector implements MusicSourceConnector {
  public readonly platform = "spotify" as const;
  private accessToken: string | null = null;
  private accountName: string | undefined;

  private async fetchWebAccessToken(): Promise<string | null> {
    if (this.accessToken) return this.accessToken;
    const ses = session.fromPartition(SPOTIFY_PARTITION);
    const cookies = await ses.cookies.get({ domain: "spotify.com" });
    const hasSpDc = cookies.some((c) => c.name === "sp_dc" && c.value);
    if (!hasSpDc) return null;

    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
    const res = await fetch(
      "https://open.spotify.com/get_access_token?reason=transport&productType=web_player",
      {
        headers: {
          Cookie: cookieHeader,
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { accessToken?: string; isAnonymous?: boolean };
    if (!data.accessToken || data.isAnonymous) return null;
    this.accessToken = data.accessToken;
    return this.accessToken;
  }

  private async apiGet<T>(url: string): Promise<T> {
    const token = await this.fetchWebAccessToken();
    if (!token) throw new Error("Conecte sua conta do Spotify primeiro.");
    const fullUrl = url.startsWith("http") ? url : `${SPOTIFY_API}${url}`;
    const res = await fetch(fullUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      this.accessToken = null;
      throw new Error("Sessão do Spotify expirada. Reconecte sua conta.");
    }
    if (!res.ok) throw new Error(`Spotify API HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  public async getStatus(): Promise<ConnectorStatus> {
    try {
      const token = await this.fetchWebAccessToken();
      if (!token) return { platform: "spotify", connected: false };
      if (!this.accountName) {
        const me = await this.apiGet<{ display_name?: string; id?: string }>("/me");
        this.accountName = me.display_name || me.id;
      }
      return { platform: "spotify", connected: true, accountName: this.accountName };
    } catch {
      return { platform: "spotify", connected: false };
    }
  }

  public async connect(): Promise<ConnectorStatus> {
    this.accessToken = null;
    const loginWin = new BrowserWindow({
      width: 520,
      height: 700,
      title: "Conectar Spotify — Cerberus Music",
      webPreferences: {
        partition: SPOTIFY_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await loginWin.loadURL("https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F");

    await new Promise<void>((resolve) => {
      const checkDone = async () => {
        const token = await this.fetchWebAccessToken().catch(() => null);
        if (token && !loginWin.isDestroyed()) loginWin.close();
      };
      loginWin.on("closed", () => resolve());
      loginWin.webContents.on("did-navigate", (_e, navUrl) => {
        if (navUrl.startsWith("https://open.spotify.com")) void checkDone();
      });
    });
    return this.getStatus();
  }

  public async disconnect(): Promise<void> {
    this.accessToken = null;
    this.accountName = undefined;
    const ses = session.fromPartition(SPOTIFY_PARTITION);
    await ses.clearStorageData({ storages: ["cookies", "localstorage"] });
  }

  public async fetchSummary(): Promise<TransferLibrarySummary> {
    const [tracksRes, albumsRes, artistsRes, playlistsRes] = await Promise.all([
      this.apiGet<{ total?: number }>("/me/tracks?limit=1"),
      this.apiGet<{ total?: number }>("/me/albums?limit=1"),
      this.apiGet<{ artists?: { total?: number } }>("/me/following?type=artist&limit=1"),
      this.apiGet<{
        total?: number;
        items?: Array<{
          id: string;
          name: string;
          tracks?: { total?: number };
          images?: Array<{ url?: string }>;
        }>;
      }>("/me/playlists?limit=50"),
    ]);

    return {
      platform: "spotify",
      accountName: this.accountName,
      likedTracksCount: tracksRes.total ?? 0,
      albumsCount: albumsRes.total ?? 0,
      artistsCount: artistsRes.artists?.total ?? 0,
      playlists: (playlistsRes.items ?? []).map((p) => ({
        id: p.id,
        title: p.name,
        trackCount: p.tracks?.total ?? 0,
        artworkUrl: p.images?.[0]?.url || "",
      })),
    };
  }

  public async fetchSelection(selection: TransferSelection): Promise<TransferPayload> {
    const likedTracks: ParsedSourceTrack[] = [];
    const albums: Array<MusicAlbum & { sourceTracks?: ParsedSourceTrack[] }> = [];
    const artists: MusicArtist[] = [];
    const playlists: ParsedSourcePlaylist[] = [];

    if (selection.includeLikedTracks) {
      let next: string | null = "/me/tracks?limit=50";
      while (next) {
        const page = await this.apiGet<{
          items?: Array<{ track?: SpotifyTrackObj }>;
          next?: string | null;
        }>(next);
        for (const row of page.items ?? []) {
          const mapped = mapSpotifyTrack(row.track);
          if (mapped) likedTracks.push(mapped);
        }
        next = page.next ?? null;
      }
    }

    if (selection.includeArtists) {
      let next: string | null = "/me/following?type=artist&limit=50";
      while (next) {
        const page = await this.apiGet<{
          artists?: {
            items?: Array<{ id: string; name: string; images?: Array<{ url?: string }> }>;
            next?: string | null;
          };
        }>(next);
        for (const a of page.artists?.items ?? []) {
          artists.push({
            id: `spotify-artist-${a.id}`,
            name: a.name,
            artworkUrl: a.images?.[0]?.url || "",
          });
        }
        next = page.artists?.next ?? null;
      }
    }

    if (selection.includeAlbums) {
      let next: string | null = "/me/albums?limit=50";
      while (next) {
        const page = await this.apiGet<{
          items?: Array<{
            album?: {
              id: string;
              name: string;
              release_date?: string;
              artists?: Array<{ name?: string }>;
              images?: Array<{ url?: string }>;
            };
          }>;
          next?: string | null;
        }>(next);
        for (const row of page.items ?? []) {
          const alb = row.album;
          if (!alb) continue;
          albums.push({
            id: `spotify-album-${alb.id}`,
            title: alb.name,
            artist: (alb.artists ?? []).map((a) => a.name).filter(Boolean).join(", "),
            artworkUrl: alb.images?.[0]?.url || "",
            year: alb.release_date?.slice(0, 4),
          });
        }
        next = page.next ?? null;
      }
    }

    for (const playlistId of selection.playlistIds ?? []) {
      const meta = await this.apiGet<{
        id: string;
        name: string;
        images?: Array<{ url?: string }>;
        tracks?: { total?: number };
      }>(`/playlists/${playlistId}?fields=id,name,images,tracks.total`);
      const tracks: ParsedSourceTrack[] = [];
      let next: string | null = `/playlists/${playlistId}/tracks?limit=100`;
      while (next) {
        const page = await this.apiGet<{
          items?: Array<{ track?: SpotifyTrackObj }>;
          next?: string | null;
        }>(next);
        for (const row of page.items ?? []) {
          const mapped = mapSpotifyTrack(row.track);
          if (mapped) tracks.push(mapped);
        }
        next = page.next ?? null;
      }
      playlists.push({
        sourcePlatform: "spotify",
        entityKind: "playlist",
        title: meta.name || "Playlist Spotify",
        artworkUrl: meta.images?.[0]?.url || "",
        tracks,
        sourceKey: `spotify-playlist-${playlistId}`,
        sourceTotal: meta.tracks?.total ?? tracks.length,
        sourceComplete: true,
      });
    }

    return { platform: "spotify", artists, albums, likedTracks, playlists };
  }
}

export const spotifyConnector = new SpotifyConnector();
