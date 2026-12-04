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

const APPLE_PARTITION = "persist:cerberus-apple-music";
const AMP_API = "https://amp-api.music.apple.com";
const APPLE_API_FILTER = {
  urls: [
    "https://amp-api.music.apple.com/*",
    "https://amp-api-edge.music.apple.com/*",
    "https://api.music.apple.com/*",
  ],
};

function readHeader(
  headers: Record<string, string>,
  names: string[]
): string | undefined {
  for (const [k, v] of Object.entries(headers)) {
    const low = k.toLowerCase();
    if (names.includes(low) && v && v.trim()) return v.trim();
  }
  return undefined;
}

function formatAppleArtwork(url?: string, size = 300): string {
  if (!url) return "";
  return url
    .replace(/\{w\}/g, String(size))
    .replace(/\{h\}/g, String(size))
    .replace(/\{f\}/g, "jpg");
}

class AppleMusicConnector implements MusicSourceConnector {
  public readonly platform = "apple" as const;
  private devToken: string | null = null;
  private userToken: string | null = null;
  private playlistTitles = new Map<string, string>();

  private async apiGet<T>(path: string): Promise<T> {
    if (!this.devToken || !this.userToken) {
      throw new Error("Conecte sua conta do Apple Music primeiro.");
    }
    const url = path.startsWith("http") ? path : `${AMP_API}${path}`;
    const authHeader = this.devToken.startsWith("Bearer ")
      ? this.devToken
      : `Bearer ${this.devToken}`;
    const res = await fetch(url, {
      headers: {
        Authorization: authHeader,
        "Music-User-Token": this.userToken,
        "Media-User-Token": this.userToken,
        Origin: "https://music.apple.com",
        Referer: "https://music.apple.com/",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Apple Music API HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  public async getStatus(): Promise<ConnectorStatus> {
    const connected = Boolean(this.devToken && this.userToken);
    return {
      platform: "apple",
      connected,
      accountName: connected ? "Apple Music" : undefined,
    };
  }

  public async connect(): Promise<ConnectorStatus> {
    const ses = session.fromPartition(APPLE_PARTITION);
    let captured = Boolean(this.devToken && this.userToken);

    const listener = (
      details: Electron.OnBeforeSendHeadersListenerDetails,
      callback: (res: Electron.BeforeSendResponse) => void
    ) => {
      const headers = details.requestHeaders;
      const auth = readHeader(headers, ["authorization"]);
      const mut = readHeader(headers, ["music-user-token", "media-user-token"]);
      if (auth) this.devToken = auth;
      if (mut) this.userToken = mut;
      if (this.devToken && this.userToken) {
        captured = true;
      }
      callback({ requestHeaders: headers });
    };
    ses.webRequest.onBeforeSendHeaders(APPLE_API_FILTER, listener);

    const loginWin = new BrowserWindow({
      width: 620,
      height: 760,
      title: "Conectar Apple Music — Cerberus Music",
      webPreferences: {
        partition: APPLE_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await loginWin.loadURL("https://music.apple.com/library/songs");

    await new Promise<void>((resolve) => {
      let polling = false;
      const timer = setInterval(() => {
        if (loginWin.isDestroyed()) return;
        if (captured) {
          loginWin.close();
          return;
        }
        if (polling) return;
        polling = true;
        void (async () => {
          try {
            if (!this.userToken) {
              const cookies = await ses.cookies.get({ name: "media-user-token" });
              const token = cookies.find((c) => c.value)?.value;
              if (token) this.userToken = decodeURIComponent(token);
            }
            if (!this.devToken || !this.userToken) {
              const extracted = (await loginWin.webContents.executeJavaScript(
                `(() => {
                  try {
                    const mk = window.MusicKit && window.MusicKit.getInstance && window.MusicKit.getInstance();
                    if (mk) {
                      return {
                        dev: mk.developerToken || null,
                        mut: mk.musicUserToken || null,
                      };
                    }
                  } catch {}
                  return { dev: null, mut: null };
                })();`
              )) as { dev?: string | null; mut?: string | null } | null;
              if (extracted?.dev && !this.devToken) this.devToken = extracted.dev;
              if (extracted?.mut && !this.userToken) this.userToken = extracted.mut;
            }
            if (this.devToken && this.userToken) {
              captured = true;
              if (!loginWin.isDestroyed()) loginWin.close();
            }
          } catch {
            // ignore transient navigation errors
          } finally {
            polling = false;
          }
        })();
      }, 900);

      loginWin.on("closed", () => {
        clearInterval(timer);
        ses.webRequest.onBeforeSendHeaders(APPLE_API_FILTER, null);
        resolve();
      });
    });

    return this.getStatus();
  }

  public async disconnect(): Promise<void> {
    this.devToken = null;
    this.userToken = null;
    this.playlistTitles.clear();
    const ses = session.fromPartition(APPLE_PARTITION);
    await ses.clearStorageData({ storages: ["cookies", "localstorage"] });
  }

  public async fetchSummary(): Promise<TransferLibrarySummary> {
    const safeGet = <T,>(path: string, fallback: T): Promise<T> =>
      this.apiGet<T>(path).catch(() => fallback);

    const [songs, albums, artists, playlists] = await Promise.all([
      safeGet<{ meta?: { total?: number }; data?: unknown[] }>(
        "/v1/me/library/songs?limit=1",
        {}
      ),
      safeGet<{ meta?: { total?: number }; data?: unknown[] }>(
        "/v1/me/library/albums?limit=1",
        {}
      ),
      safeGet<{ meta?: { total?: number }; data?: unknown[] }>(
        "/v1/me/library/artists?limit=1",
        {}
      ),
      safeGet<{
        data?: Array<{
          id: string;
          attributes?: { name?: string; artwork?: { url?: string } };
        }>;
      }>("/v1/me/library/playlists?limit=50", {}),
    ]);

    this.playlistTitles.clear();
    const mappedPlaylists = (playlists.data ?? []).map((p) => {
      const title = p.attributes?.name || "Playlist Apple Music";
      this.playlistTitles.set(p.id, title);
      return {
        id: p.id,
        title,
        trackCount: 0,
        artworkUrl: formatAppleArtwork(p.attributes?.artwork?.url, 300),
      };
    });

    return {
      platform: "apple",
      accountName: "Apple Music",
      likedTracksCount: songs.meta?.total ?? songs.data?.length ?? 0,
      albumsCount: albums.meta?.total ?? albums.data?.length ?? 0,
      artistsCount: artists.meta?.total ?? artists.data?.length ?? 0,
      playlists: mappedPlaylists,
    };
  }

  public async fetchSelection(selection: TransferSelection): Promise<TransferPayload> {
    const likedTracks: ParsedSourceTrack[] = [];
    const albums: Array<MusicAlbum & { sourceTracks?: ParsedSourceTrack[] }> = [];
    const artists: MusicArtist[] = [];
    const playlists: ParsedSourcePlaylist[] = [];

    if (selection.includeLikedTracks) {
      let next: string | null = "/v1/me/library/songs?limit=100";
      while (next) {
        const page = await this.apiGet<{
          data?: Array<{
            id: string;
            attributes?: {
              name?: string;
              artistName?: string;
              albumName?: string;
              durationInMillis?: number;
              isrc?: string;
              artwork?: { url?: string };
            };
          }>;
          next?: string;
        }>(next);
        for (const row of page.data ?? []) {
          const a = row.attributes;
          if (!a?.name) continue;
          likedTracks.push({
            title: a.name,
            artist: a.artistName || "",
            album: a.albumName,
            durationSec: a.durationInMillis ? Math.round(a.durationInMillis / 1000) : undefined,
            isrc: a.isrc,
            sourceId: row.id,
            artworkUrl: formatAppleArtwork(a.artwork?.url, 300),
          });
        }
        next = page.next ?? null;
      }
    }

    if (selection.includeArtists) {
      let next: string | null = "/v1/me/library/artists?limit=100&include=catalog";
      while (next) {
        const page = await this.apiGet<{
          data?: Array<{
            id: string;
            attributes?: { name?: string };
            relationships?: {
              catalog?: {
                data?: Array<{
                  attributes?: { artwork?: { url?: string } };
                }>;
              };
            };
          }>;
          next?: string;
        }>(next);
        for (const a of page.data ?? []) {
          if (!a.attributes?.name) continue;
          const catalogArt = a.relationships?.catalog?.data?.[0]?.attributes?.artwork?.url;
          artists.push({
            id: `apple-artist-${a.id}`,
            name: a.attributes.name,
            artworkUrl: formatAppleArtwork(catalogArt, 300),
          });
        }
        next = page.next ?? null;
      }
    }

    if (selection.includeAlbums) {
      let next: string | null = "/v1/me/library/albums?limit=100";
      while (next) {
        const page = await this.apiGet<{
          data?: Array<{
            id: string;
            attributes?: {
              name?: string;
              artistName?: string;
              artwork?: { url?: string };
            };
          }>;
          next?: string;
        }>(next);
        for (const alb of page.data ?? []) {
          if (!alb.attributes?.name) continue;
          albums.push({
            id: `apple-album-${alb.id}`,
            title: alb.attributes.name,
            artist: alb.attributes.artistName || "",
            artworkUrl: formatAppleArtwork(alb.attributes.artwork?.url, 300),
          });
        }
        next = page.next ?? null;
      }
    }

    for (const playlistId of selection.playlistIds ?? []) {
      const tracks: ParsedSourceTrack[] = [];
      let next: string | null = `/v1/me/library/playlists/${playlistId}/tracks?limit=100`;
      while (next) {
        const page = await this.apiGet<{
          data?: Array<{
            id: string;
            attributes?: {
              name?: string;
              artistName?: string;
              albumName?: string;
              durationInMillis?: number;
              isrc?: string;
              artwork?: { url?: string };
            };
          }>;
          next?: string;
        }>(next).catch(() => ({ data: [], next: undefined }));
        for (const row of page.data ?? []) {
          const a = row.attributes;
          if (!a?.name) continue;
          tracks.push({
            title: a.name,
            artist: a.artistName || "",
            album: a.albumName,
            durationSec: a.durationInMillis ? Math.round(a.durationInMillis / 1000) : undefined,
            isrc: a.isrc,
            sourceId: row.id,
            artworkUrl: formatAppleArtwork(a.artwork?.url, 300),
          });
        }
        next = page.next ?? null;
      }
      playlists.push({
        sourcePlatform: "apple",
        entityKind: "playlist",
        title: this.playlistTitles.get(playlistId) || `Playlist Apple (${playlistId.slice(-6)})`,
        artworkUrl: tracks[0]?.artworkUrl || "",
        tracks,
        sourceKey: `apple-playlist-${playlistId}`,
        sourceComplete: true,
      });
    }

    return { platform: "apple", artists, albums, likedTracks, playlists };
  }
}

export const appleMusicConnector = new AppleMusicConnector();
