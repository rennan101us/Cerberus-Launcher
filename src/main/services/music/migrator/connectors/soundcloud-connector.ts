import { BrowserWindow, session } from "electron";
import type {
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

const SC_PARTITION = "persist:cerberus-soundcloud";
const SC_API = "https://api-v2.soundcloud.com";

class SoundCloudConnector implements MusicSourceConnector {
  public readonly platform = "soundcloud" as const;
  private oauthToken: string | null = null;
  private clientId: string | null = null;
  private accountName: string | undefined;

  private async apiGet<T>(path: string): Promise<T> {
    if (!this.oauthToken) throw new Error("Conecte sua conta do SoundCloud primeiro.");
    const sep = path.includes("?") ? "&" : "?";
    const base = path.startsWith("http") ? path : `${SC_API}${path}`;
    const url = this.clientId ? `${base}${sep}client_id=${this.clientId}` : base;
    const res = await fetch(url, {
      headers: { Authorization: `OAuth ${this.oauthToken}` },
    });
    if (!res.ok) throw new Error(`SoundCloud API HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  public async getStatus(): Promise<ConnectorStatus> {
    if (!this.oauthToken) {
      const ses = session.fromPartition(SC_PARTITION);
      const cookies = await ses.cookies.get({ domain: "soundcloud.com" });
      const tok = cookies.find((c) => c.name === "oauth_token")?.value;
      if (tok) this.oauthToken = tok;
    }
    return {
      platform: "soundcloud",
      connected: Boolean(this.oauthToken),
      accountName: this.accountName || (this.oauthToken ? "SoundCloud" : undefined),
    };
  }

  public async connect(): Promise<ConnectorStatus> {
    const ses = session.fromPartition(SC_PARTITION);
    const filter = { urls: ["https://api-v2.soundcloud.com/*"] };
    let captured = false;

    ses.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
      const auth =
        details.requestHeaders["Authorization"] ||
        details.requestHeaders["authorization"];
      if (auth?.startsWith("OAuth ")) {
        this.oauthToken = auth.slice(6).trim();
        captured = true;
      }
      try {
        const u = new URL(details.url);
        const cid = u.searchParams.get("client_id");
        if (cid) this.clientId = cid;
      } catch {
        // ignore
      }
      callback({ requestHeaders: details.requestHeaders });
    });

    const loginWin = new BrowserWindow({
      width: 540,
      height: 700,
      title: "Conectar SoundCloud — Cerberus Music",
      webPreferences: {
        partition: SC_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await loginWin.loadURL("https://soundcloud.com/signin");

    await new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        if (captured && !loginWin.isDestroyed()) loginWin.close();
      }, 600);
      loginWin.on("closed", () => {
        clearInterval(timer);
        ses.webRequest.onBeforeSendHeaders(filter, null);
        resolve();
      });
    });

    return this.getStatus();
  }

  public async disconnect(): Promise<void> {
    this.oauthToken = null;
    this.clientId = null;
    this.accountName = undefined;
    const ses = session.fromPartition(SC_PARTITION);
    await ses.clearStorageData({ storages: ["cookies", "localstorage"] });
  }

  public async fetchSummary(): Promise<TransferLibrarySummary> {
    const me = await this.apiGet<{
      id: number;
      username?: string;
      likes_count?: number;
      followings_count?: number;
    }>("/me");
    this.accountName = me.username;
    const playlistsRes = await this.apiGet<{
      collection?: Array<{
        id: number;
        title?: string;
        track_count?: number;
        artwork_url?: string;
      }>;
    }>(`/users/${me.id}/playlists?limit=50`);

    return {
      platform: "soundcloud",
      accountName: me.username,
      likedTracksCount: me.likes_count ?? 0,
      albumsCount: 0,
      artistsCount: me.followings_count ?? 0,
      playlists: (playlistsRes.collection ?? []).map((p) => ({
        id: String(p.id),
        title: p.title || "Playlist SoundCloud",
        trackCount: p.track_count ?? 0,
        artworkUrl: p.artwork_url || "",
      })),
    };
  }

  public async fetchSelection(selection: TransferSelection): Promise<TransferPayload> {
    const me = await this.apiGet<{ id: number }>("/me");
    const likedTracks: ParsedSourceTrack[] = [];
    const artists: MusicArtist[] = [];
    const playlists: ParsedSourcePlaylist[] = [];

    if (selection.includeLikedTracks) {
      let next: string | null = `/users/${me.id}/likes?limit=50`;
      while (next) {
        const page = await this.apiGet<{
          collection?: Array<{
            track?: {
              id: number;
              title?: string;
              duration?: number;
              artwork_url?: string;
              user?: { username?: string };
            };
          }>;
          next_href?: string | null;
        }>(next);
        for (const item of page.collection ?? []) {
          if (!item.track?.title) continue;
          likedTracks.push({
            title: item.track.title,
            artist: item.track.user?.username || "",
            durationSec: item.track.duration ? Math.round(item.track.duration / 1000) : undefined,
            sourceId: String(item.track.id),
            artworkUrl: item.track.artwork_url || "",
          });
        }
        next = page.next_href ?? null;
      }
    }

    if (selection.includeArtists) {
      let next: string | null = `/users/${me.id}/followings?limit=50`;
      while (next) {
        const page = await this.apiGet<{
          collection?: Array<{ id: number; username?: string; avatar_url?: string }>;
          next_href?: string | null;
        }>(next);
        for (const u of page.collection ?? []) {
          if (!u.username) continue;
          artists.push({
            id: `sc-artist-${u.id}`,
            name: u.username,
            artworkUrl: u.avatar_url || "",
          });
        }
        next = page.next_href ?? null;
      }
    }

    for (const playlistId of selection.playlistIds ?? []) {
      const p = await this.apiGet<{
        id: number;
        title?: string;
        artwork_url?: string;
        tracks?: Array<{
          id: number;
          title?: string;
          duration?: number;
          artwork_url?: string;
          user?: { username?: string };
        }>;
      }>(`/playlists/${playlistId}`);
      playlists.push({
        sourcePlatform: "soundcloud",
        entityKind: "playlist",
        title: p.title || "Playlist SoundCloud",
        artworkUrl: p.artwork_url || "",
        sourceKey: `sc-playlist-${p.id}`,
        sourceComplete: true,
        tracks: (p.tracks ?? [])
          .filter((t) => t.title)
          .map((t) => ({
            title: t.title!,
            artist: t.user?.username || "",
            durationSec: t.duration ? Math.round(t.duration / 1000) : undefined,
            sourceId: String(t.id),
            artworkUrl: t.artwork_url || "",
          })),
      });
    }

    return { platform: "soundcloud", artists, albums: [], likedTracks, playlists };
  }
}

export const soundCloudConnector = new SoundCloudConnector();
