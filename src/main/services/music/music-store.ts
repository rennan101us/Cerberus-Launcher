import fs from "node:fs";
import path from "node:path";
import type {
  MusicAlbum,
  MusicArtist,
  MusicPlaylist,
  MusicPodcastChannel,
  MusicSettings,
  MusicTrack,
  MusicUserLibrary,
} from "../../../types/ipc/music.ipc.types";

const MUSIC_VOLUME_KEY = "cerberus:music:volume";
const MUSIC_MINI_POS_KEY = "cerberus:music:mini_pos";
const MUSIC_SETTINGS_KEY = "cerberus:music:settings";
const MUSIC_LOCAL_PLAYLISTS_KEY = "cerberus:music:local_playlists";

const DEFAULT_MUSIC_SETTINGS: MusicSettings = {
  miniPlayerOpacityMode: "both",
  integratedSoundwaveMode: false,
  blockPoliticalPodcasts: true,
  torrentCacheLimitMb: 2048,
};
const MUSIC_SAVED_TRACKS_KEY = "cerberus:music:saved_tracks";
const MUSIC_SAVED_ALBUMS_KEY = "cerberus:music:saved_albums";
const MUSIC_SAVED_ARTISTS_KEY = "cerberus:music:saved_artists";
const MUSIC_SAVED_PODCASTS_KEY = "cerberus:music:saved_podcasts";
const MUSIC_RECENTLY_PLAYED_KEY = "cerberus:music:recently_played";
const MUSIC_HIDDEN_IDS_KEY = "cerberus:music:hidden_ids";

export interface MusicStoreAdapter {
  get(key: string): Promise<string | undefined>;
  put(key: string, value: string): Promise<void>;
}

let jsonCache: Record<string, string> | null = null;

async function getStoreFilePath(): Promise<string> {
  const { app } = await import("electron");
  return path.join(app.getPath("userData"), "cerberus-music-store.json");
}

async function loadJsonCache(): Promise<Record<string, string>> {
  if (jsonCache) return jsonCache;
  try {
    const filePath = await getStoreFilePath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        jsonCache = parsed as Record<string, string>;
        return jsonCache;
      }
    }
  } catch {
    // ignore corrupt/missing file
  }
  jsonCache = {};
  return jsonCache;
}

async function saveJsonCache(data: Record<string, string>): Promise<void> {
  try {
    const filePath = await getStoreFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch {
    // ignore disk errors
  }
}

const defaultAdapter: MusicStoreAdapter = {
  async get(key: string) {
    const cache = await loadJsonCache();
    if (typeof cache[key] === "string") return cache[key];
    try {
      const { db } = await import("@main/level");
      const value = await db.get<string, unknown>(key, { valueEncoding: "utf8" });
      if (typeof value === "string") {
        cache[key] = value;
        await saveJsonCache(cache);
        return value;
      }
    } catch {
      // fallback not found
    }
    return undefined;
  },
  async put(key: string, value: string) {
    const cache = await loadJsonCache();
    cache[key] = value;
    await saveJsonCache(cache);
    try {
      const { db } = await import("@main/level");
      await db.put<string, string>(key, value, { valueEncoding: "utf8" });
    } catch {
      // JSON file is already persisted atomically
    }
  },
};

export class MusicStore {
  private adapter: MusicStoreAdapter;

  constructor(adapter: MusicStoreAdapter = defaultAdapter) {
    this.adapter = adapter;
  }

  public async getVolume(): Promise<number> {
    const raw = await this.adapter.get(MUSIC_VOLUME_KEY);
    const parsed = raw !== undefined ? Number(raw) : NaN;
    if (!Number.isFinite(parsed)) return 75;
    return Math.max(0, Math.min(100, Math.round(parsed)));
  }

  public async setVolume(volume: number): Promise<number> {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)));
    await this.adapter.put(MUSIC_VOLUME_KEY, String(clamped));
    return clamped;
  }

  public async getMiniPlayerPosition(): Promise<{ x: number; y: number } | null> {
    const raw = await this.adapter.get(MUSIC_MINI_POS_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.x === "number" && typeof parsed?.y === "number") {
        return { x: Math.round(parsed.x), y: Math.round(parsed.y) };
      }
    } catch {
      // ignore
    }
    return null;
  }

  public async setMiniPlayerPosition(pos: { x: number; y: number }): Promise<void> {
    await this.adapter.put(
      MUSIC_MINI_POS_KEY,
      JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) })
    );
  }

  public async getSettings(): Promise<MusicSettings> {
    const raw = await this.adapter.get(MUSIC_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_MUSIC_SETTINGS };
    try {
      const parsed = JSON.parse(raw) as Partial<MusicSettings>;
      return {
        ...DEFAULT_MUSIC_SETTINGS,
        ...parsed,
      };
    } catch {
      return { ...DEFAULT_MUSIC_SETTINGS };
    }
  }

  public async updateSettings(
    partial: Partial<MusicSettings>
  ): Promise<MusicSettings> {
    const current = await this.getSettings();
    const next: MusicSettings = { ...current, ...partial };
    await this.adapter.put(MUSIC_SETTINGS_KEY, JSON.stringify(next));
    return next;
  }

  public async getHiddenYtIds(): Promise<string[]> {
    return this.getJsonList<string>(MUSIC_HIDDEN_IDS_KEY);
  }

  public async hideYtId(id: string): Promise<string[]> {
    const list = await this.getHiddenYtIds();
    if (!list.includes(id)) {
      list.push(id);
      await this.adapter.put(MUSIC_HIDDEN_IDS_KEY, JSON.stringify(list));
    }
    return list;
  }

  public async getLocalPlaylists(): Promise<MusicPlaylist[]> {
    const raw = await this.adapter.get(MUSIC_LOCAL_PLAYLISTS_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public async upsertLocalPlaylist(playlist: MusicPlaylist): Promise<MusicPlaylist> {
    const existing = await this.getLocalPlaylists();
    const idx = existing.findIndex((item) => item.id === playlist.id);
    const normalized: MusicPlaylist = {
      ...playlist,
      source: "local",
      tracks: playlist.tracks ?? [],
      trackCount: playlist.tracks?.length ?? playlist.trackCount ?? 0,
      createdAt: playlist.createdAt ?? Date.now(),
    };
    if (idx >= 0) {
      existing[idx] = normalized;
    } else {
      existing.unshift(normalized);
    }
    await this.adapter.put(MUSIC_LOCAL_PLAYLISTS_KEY, JSON.stringify(existing));
    return normalized;
  }

  public async appendTrackToLocalPlaylist(
    playlistId: string,
    track: MusicTrack
  ): Promise<MusicPlaylist | null> {
    const existing = await this.getLocalPlaylists();
    const target = existing.find((item) => item.id === playlistId);
    if (!target) return null;
    const tracks = target.tracks ?? [];
    if (!tracks.some((t) => t.id === track.id)) {
      tracks.push(track);
    }
    target.tracks = tracks;
    target.trackCount = tracks.length;
    if (!target.artworkUrl && track.artworkUrl) {
      target.artworkUrl = track.artworkUrl;
    }
    await this.adapter.put(MUSIC_LOCAL_PLAYLISTS_KEY, JSON.stringify(existing));
    return target;
  }

  public async appendTracksToLocalPlaylist(
    playlistId: string,
    newTracks: MusicTrack[]
  ): Promise<MusicPlaylist | null> {
    const existing = await this.getLocalPlaylists();
    const target = existing.find((item) => item.id === playlistId);
    if (!target) return null;
    const tracks = target.tracks ?? [];
    for (const track of newTracks) {
      if (!tracks.some((t) => t.id === track.id)) {
        tracks.push(track);
      }
    }
    target.tracks = tracks;
    target.trackCount = tracks.length;
    if (!target.artworkUrl && tracks[0]?.artworkUrl) {
      target.artworkUrl = tracks[0].artworkUrl;
    }
    await this.adapter.put(MUSIC_LOCAL_PLAYLISTS_KEY, JSON.stringify(existing));
    return target;
  }

  public async removeTrackFromLocalPlaylist(
    playlistId: string,
    trackId: string
  ): Promise<MusicPlaylist | null> {
    const existing = await this.getLocalPlaylists();
    const target = existing.find((item) => item.id === playlistId);
    if (!target) return null;
    const tracks = (target.tracks ?? []).filter((t) => t.id !== trackId);
    target.tracks = tracks;
    target.trackCount = tracks.length;
    target.artworkUrl = tracks[0]?.artworkUrl || target.artworkUrl || "";
    await this.adapter.put(MUSIC_LOCAL_PLAYLISTS_KEY, JSON.stringify(existing));
    return target;
  }

  public async reorderLocalPlaylistTracks(
    playlistId: string,
    orderedTrackIds: string[]
  ): Promise<MusicPlaylist | null> {
    const existing = await this.getLocalPlaylists();
    const target = existing.find((item) => item.id === playlistId);
    if (!target) return null;
    const tracks = target.tracks ?? [];
    const byId = new Map(tracks.map((t) => [t.id, t]));
    const reordered: MusicTrack[] = [];
    for (const id of orderedTrackIds) {
      const found = byId.get(id);
      if (found) {
        reordered.push(found);
        byId.delete(id);
      }
    }
    for (const remaining of byId.values()) {
      reordered.push(remaining);
    }
    target.tracks = reordered;
    target.trackCount = reordered.length;
    await this.adapter.put(MUSIC_LOCAL_PLAYLISTS_KEY, JSON.stringify(existing));
    return target;
  }

  public async createLocalPlaylist(
    title: string,
    initialTracks: MusicTrack[] = []
  ): Promise<MusicPlaylist> {
    const clean = title.trim() || "Nova Playlist";
    const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return this.upsertLocalPlaylist({
      id,
      title: clean,
      subtitle: `${initialTracks.length} músicas`,
      artworkUrl: initialTracks[0]?.artworkUrl || "",
      trackCount: initialTracks.length,
      source: "local",
      tracks: initialTracks,
      createdAt: Date.now(),
    });
  }

  public async deleteLocalPlaylist(playlistId: string): Promise<boolean> {
    const existing = await this.getLocalPlaylists();
    const next = existing.filter((item) => item.id !== playlistId);
    if (next.length === existing.length) return false;
    await this.adapter.put(MUSIC_LOCAL_PLAYLISTS_KEY, JSON.stringify(next));
    return true;
  }

  public async renameLocalPlaylist(
    playlistId: string,
    newTitle: string
  ): Promise<MusicPlaylist | null> {
    const trimmed = newTitle.trim();
    if (!trimmed) return null;
    const existing = await this.getLocalPlaylists();
    const target = existing.find((item) => item.id === playlistId);
    if (!target) return null;
    target.title = trimmed;
    await this.adapter.put(MUSIC_LOCAL_PLAYLISTS_KEY, JSON.stringify(existing));
    return target;
  }

  private async getJsonList<T>(key: string): Promise<T[]> {
    const raw = await this.adapter.get(key);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }

  public async getSavedTracks(): Promise<MusicTrack[]> {
    return this.getJsonList<MusicTrack>(MUSIC_SAVED_TRACKS_KEY);
  }

  public async saveTrack(track: MusicTrack): Promise<MusicTrack[]> {
    const list = await this.getSavedTracks();
    if (!list.some((t) => t.id === track.id)) {
      list.unshift({ ...track, savedAt: track.savedAt ?? Date.now() });
      await this.adapter.put(MUSIC_SAVED_TRACKS_KEY, JSON.stringify(list));
    }
    return list;
  }

  public async removeTrack(trackId: string): Promise<MusicTrack[]> {
    const list = (await this.getSavedTracks()).filter((t) => t.id !== trackId);
    await this.adapter.put(MUSIC_SAVED_TRACKS_KEY, JSON.stringify(list));
    return list;
  }

  public async getSavedAlbums(): Promise<MusicAlbum[]> {
    return this.getJsonList<MusicAlbum>(MUSIC_SAVED_ALBUMS_KEY);
  }

  public async saveAlbum(album: MusicAlbum): Promise<MusicAlbum[]> {
    const list = await this.getSavedAlbums();
    const idx = list.findIndex((a) => a.id === album.id);
    const normalized: MusicAlbum = { ...album, savedAt: album.savedAt ?? Date.now() };
    if (idx >= 0) {
      list[idx] = normalized;
    } else {
      list.unshift(normalized);
    }
    await this.adapter.put(MUSIC_SAVED_ALBUMS_KEY, JSON.stringify(list));
    return list;
  }

  public async removeAlbum(albumId: string): Promise<MusicAlbum[]> {
    const list = (await this.getSavedAlbums()).filter((a) => a.id !== albumId);
    await this.adapter.put(MUSIC_SAVED_ALBUMS_KEY, JSON.stringify(list));
    return list;
  }

  public async getSavedArtists(): Promise<MusicArtist[]> {
    return this.getJsonList<MusicArtist>(MUSIC_SAVED_ARTISTS_KEY);
  }

  public async saveArtist(artist: MusicArtist): Promise<MusicArtist[]> {
    const list = await this.getSavedArtists();
    if (!list.some((a) => a.id === artist.id || a.name.toLowerCase() === artist.name.toLowerCase())) {
      list.unshift({ ...artist, savedAt: artist.savedAt ?? Date.now() });
      await this.adapter.put(MUSIC_SAVED_ARTISTS_KEY, JSON.stringify(list));
    }
    return list;
  }

  public async removeArtist(artistId: string): Promise<MusicArtist[]> {
    const list = (await this.getSavedArtists()).filter((a) => a.id !== artistId);
    await this.adapter.put(MUSIC_SAVED_ARTISTS_KEY, JSON.stringify(list));
    return list;
  }

  public async getSavedPodcasts(): Promise<MusicPodcastChannel[]> {
    return this.getJsonList<MusicPodcastChannel>(MUSIC_SAVED_PODCASTS_KEY);
  }

  public async savePodcast(
    podcast: MusicPodcastChannel
  ): Promise<MusicPodcastChannel[]> {
    const list = await this.getSavedPodcasts();
    const exists = list.some(
      (p) =>
        p.id === podcast.id ||
        p.name.toLowerCase() === podcast.name.toLowerCase()
    );
    if (!exists) {
      list.unshift({ ...podcast, savedAt: podcast.savedAt ?? Date.now() });
      await this.adapter.put(MUSIC_SAVED_PODCASTS_KEY, JSON.stringify(list));
    }
    return list;
  }

  public async removePodcast(podcastId: string): Promise<MusicPodcastChannel[]> {
    const list = (await this.getSavedPodcasts()).filter(
      (p) => p.id !== podcastId
    );
    await this.adapter.put(MUSIC_SAVED_PODCASTS_KEY, JSON.stringify(list));
    return list;
  }

  public async getRecentlyPlayed(): Promise<MusicTrack[]> {
    return this.getJsonList<MusicTrack>(MUSIC_RECENTLY_PLAYED_KEY);
  }

  public async recordRecentlyPlayed(track: MusicTrack): Promise<MusicTrack[]> {
    const list = (await this.getRecentlyPlayed()).filter((t) => t.id !== track.id);
    list.unshift({ ...track, playedAt: Date.now() });
    await this.adapter.put(MUSIC_RECENTLY_PLAYED_KEY, JSON.stringify(list));
    return list;
  }

  public async removeRecentlyPlayed(trackId: string): Promise<MusicTrack[]> {
    const list = (await this.getRecentlyPlayed()).filter((t) => t.id !== trackId);
    await this.adapter.put(MUSIC_RECENTLY_PLAYED_KEY, JSON.stringify(list));
    return list;
  }

  public async getUserLibrary(): Promise<MusicUserLibrary> {
    const [tracks, albums, artists, playlists, recentlyPlayed] = await Promise.all([
      this.getSavedTracks(),
      this.getSavedAlbums(),
      this.getSavedArtists(),
      this.getLocalPlaylists(),
      this.getRecentlyPlayed(),
    ]);
    return { tracks, albums, artists, playlists, recentlyPlayed };
  }
}

export const musicStore = new MusicStore();
