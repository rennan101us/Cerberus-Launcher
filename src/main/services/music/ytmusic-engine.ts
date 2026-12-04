import { musicInlineVideoService } from "./music-inline-video-service";
import { readYoutubeInitialData, parseYoutubeTracks } from "./youtube-search-parser.js";
import { searchYtMusicInnerTube } from "./ytmusic-innertube-search.js";
import {
  resolveFailoverMusicStream,
  resolveHybridMusicStream,
  type StreamSourceKind,
} from "./hybrid-stream-resolver.js";
import { nativeAudioEngine } from "./native-audio-engine.js";
import { musicTorrentStreamer } from "./torrent/music-torrent-streamer.js";
import { app, BrowserWindow, session } from "electron";
import { CerberusYouTubeAdBlocker } from "@main/services/pip/youtube-adblock";
import type {
  MusicControlAction,
  MusicPlayerState,
  MusicPlaylist,
  MusicSectionId,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";
import { musicStore } from "./music-store";
import {
  buildYtMusicVolumeScript,
  YTMUSIC_PLAYER_STATE_SCRIPT,
  YTMUSIC_SCRAPE_LYRICS_SCRIPT,
} from "./ytmusic-bridge-script";

// Shared partition with Video PiP so signing in on Music also signs in on PiP
export const MUSIC_PARTITION = "persist:cerberus-pip";
const YTMUSIC_HOME = "https://music.youtube.com/";

export function upgradeArtworkUrl(url: string, videoId?: string): string {
  if (!url) {
    return videoId ? `https://i.ytimg.com/vi/${videoId}/sddefault.jpg` : "";
  }
  if (url.includes("googleusercontent.com")) {
    return url.replace(/=w\d+-h\d+[^&\s]*/i, "=w544-h544-l90-rj");
  }
  if (url.includes("i.ytimg.com") && url.includes("hqdefault.jpg")) {
    return url.replace("hqdefault.jpg", "sddefault.jpg");
  }
  return url;
}

const SECTION_QUERIES: Record<MusicSectionId, string> = {
  recent: "top hits official audio",
  library: "top hits official audio",
  playlists: "best gaming music playlist",
  albums: "popular full album official audio",
  artists: "top artists official audio",
  radios: "lofi chill synthwave gaming radio mix",
  podcasts: "podcast completo episodio",
  new: "new music releases 2026 official audio",
  recommended: "trending music official audio",
};

class YtMusicEngine {
  private win: BrowserWindow | null = null;
  private queuePosition = -1;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private playGeneration = 0;
  private activeStreamKind: StreamSourceKind | null = null;
  private failoverAttemptedForGen = -1;
  private state: MusicPlayerState = {
    ready: true,
    isSignedIn: false,
    isPlaying: false,
    shuffle: false,
    autoNext: true,
    currentTimeSec: 0,
    durationSec: 0,
    volume: 75,
    isMuted: false,
    streamStatus: "idle",
    streamBadge: undefined,
    track: null,
    queue: [],
  };

  constructor() {
    musicInlineVideoService.setPlaybackListener((snapshot) => {
      if (!musicInlineVideoService.isActiveFor(this.state.track?.id)) return;
      this.state.isPlaying = snapshot.isPlaying;
      this.state.currentTimeSec = snapshot.currentTimeSec;
      if (Number.isFinite(snapshot.durationSec) && snapshot.durationSec > 0) {
        this.state.durationSec = snapshot.durationSec;
      }
      this.broadcastState();
    });
    nativeAudioEngine.setCallbacks({
      onStateChange: (snap) => {
        if (musicInlineVideoService.isActiveFor(this.state.track?.id)) return;
        this.state.isPlaying = snap.isPlaying;
        this.state.currentTimeSec = snap.currentTimeSec;
        if (snap.durationSec > 0) this.state.durationSec = snap.durationSec;
        if (snap.isPlaying && this.state.streamStatus !== "streaming") {
          this.state.streamStatus = "streaming";
        }
        this.broadcastState();
      },
      onEnded: () => {
        if (musicInlineVideoService.isActiveFor(this.state.track?.id)) return;
        this.state.isPlaying = false;
        this.broadcastState();
        if (this.state.autoNext && this.state.queue.length > 1) {
          void this.control("next").catch(() => {});
        }
      },
      onError: () => {
        void this.handlePlaybackFailover();
      },
    });
    app.on("before-quit", () => this.dispose());
    app.whenReady().then(() => {
      void this.hydratePersistedState();
    });
  }

  public async hydratePersistedState(): Promise<void> {
    try {
      this.state.volume = await musicStore.getVolume();
      this.state.isMuted = this.state.volume === 0;
      const settings = await musicStore.getSettings();
      if (typeof settings.torrentCacheLimitMb === "number") {
        musicTorrentStreamer.setCacheLimitMb(settings.torrentCacheLimitMb);
      }
      const signedIn = await this.checkPersistedAuth();
      if (signedIn !== this.state.isSignedIn) {
        this.state.isSignedIn = signedIn;
      }
      this.broadcastState();
    } catch {
      // ignore startup errors
    }
  }

  public async checkPersistedAuth(): Promise<boolean> {
    try {
      const ses = session.fromPartition(MUSIC_PARTITION);
      const cookies = await ses.cookies.get({ domain: "youtube.com" });
      const hasAuth = cookies.some(
        (c) =>
          c.name === "SAPISID" ||
          c.name === "__Secure-3PAPISID" ||
          c.name === "SSID" ||
          c.name === "LOGIN_INFO"
      );
      if (hasAuth) return true;
    } catch {
      // ignore
    }
    return this.state.isSignedIn;
  }

  public getState(): MusicPlayerState {
    return { ...this.state };
  }

  private broadcastState(): void {
    const snapshot = this.getState();
    musicInlineVideoService.sync(snapshot);
    for (const w of BrowserWindow.getAllWindows()) {
      if (w !== this.win && !w.isDestroyed()) {
        w.webContents.send("music:state-changed", snapshot);
      }
    }
    void import("./mini-player-overlay")
      .then((m) => m.miniPlayerOverlay.syncState(snapshot))
      .catch(() => {});
  }

  public async ensureWindow(): Promise<BrowserWindow> {
    if (this.win && !this.win.isDestroyed()) return this.win;

    const ses = session.fromPartition(MUSIC_PARTITION);
    CerberusYouTubeAdBlocker.attachToSession(ses);
    this.state.volume = await musicStore.getVolume();

    this.win = new BrowserWindow({
      show: false,
      width: 1024,
      height: 700,
      webPreferences: {
        partition: MUSIC_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });

    CerberusYouTubeAdBlocker.attachToWebContents(this.win.webContents);
    this.win.on("closed", () => {
      this.win = null;
      this.stopPolling();
    });

    await this.win.loadURL(YTMUSIC_HOME).catch(() => {});
    this.state.ready = true;
    this.startPolling();
    return this.win;
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      void this.syncFromWindow();
    }, 1000);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async syncFromWindow(): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      const raw = await this.win.webContents.executeJavaScript(
        YTMUSIC_PLAYER_STATE_SCRIPT
      );
      if (!raw || typeof raw !== "object") return;
      const cookieSignedIn = await this.checkPersistedAuth();
      this.state.isSignedIn = Boolean(raw.isSignedIn) || cookieSignedIn;
      this.state.isPlaying = Boolean(raw.isPlaying);
      this.state.currentTimeSec = Number(raw.currentTimeSec) || 0;
      this.state.durationSec = Number(raw.durationSec) || 0;

      // Enforce configured volume if YouTube Music reset it (e.g. fresh video mount at 100%)
      if (
        typeof raw.volume === "number" &&
        Math.abs(raw.volume - this.state.volume) > 2
      ) {
        void this.win.webContents
          .executeJavaScript(buildYtMusicVolumeScript(this.state.volume))
          .catch(() => {});
      }

      if (raw.videoId && raw.title) {
        const existingTrack = this.state.track?.id === raw.videoId ? this.state.track : null;
        const existingMotion =
          this.state.track?.id === raw.videoId
            ? this.state.track?.motionArtworkUrl
            : undefined;
        this.state.track = {
          id: raw.videoId,
          title: existingTrack?.title || raw.title,
          artist: existingTrack?.artist || raw.artist || "YouTube Music",
          album: existingTrack?.album,
          catalogueId: existingTrack?.catalogueId,
          artistId: existingTrack?.artistId,
          albumId: existingTrack?.albumId,
          durationSec: this.state.durationSec,
          artworkUrl: upgradeArtworkUrl(raw.artworkUrl, raw.videoId),
          motionArtworkUrl: existingMotion,
          source: "ytmusic",
        };
      }
      this.broadcastState();
    } catch {
      // Ignore transient navigation errors
    }
  }

  private pausePipIfOpen(): void {
    void import("../pip/pip-window-service")
      .then(({ PipWindowService }) => {
        PipWindowService.pauseVideo();
      })
      .catch(() => {});
  }

  private async handlePlaybackFailover(): Promise<void> {
    const gen = this.playGeneration;
    if (
      !this.state.track ||
      !this.activeStreamKind ||
      this.failoverAttemptedForGen === gen
    ) {
      return;
    }
    this.failoverAttemptedForGen = gen;
    const track = this.state.track;
    const failedKind = this.activeStreamKind;

    const alt = await resolveFailoverMusicStream(
      track,
      failedKind,
      (query, limit) => this.searchTracks(query, limit, true),
      (status, badge) => {
        if (this.playGeneration !== gen) return;
        this.state.streamStatus = status;
        if (badge) this.state.streamBadge = badge;
        this.broadcastState();
      }
    );

    if (this.playGeneration !== gen || !alt) return;
    this.activeStreamKind = alt.kind;
    this.state.track = alt.resolvedTrack;
    this.state.streamBadge = alt.badge;
    this.state.streamStatus = "buffering";
    this.broadcastState();
    await nativeAudioEngine.loadAndPlay(alt.streamUrl, this.state.volume);
  }

  public async playTrack(
    track: MusicTrack,
    queue?: MusicTrack[]
  ): Promise<MusicPlayerState> {
    this.pausePipIfOpen();
    const gen = ++this.playGeneration;
    this.failoverAttemptedForGen = -1;
    const originalTrack = track;

    this.state.track = { ...track };
    this.state.currentTimeSec = 0;
    this.state.durationSec = track.durationSec || 0;
    this.state.streamStatus = "resolving";
    this.state.streamBadge = "Carregando...";
    if (Array.isArray(queue) && queue.length > 0) {
      this.state.queue = queue;
      this.queuePosition = queue.indexOf(originalTrack);
    }
    this.broadcastState();

    const resolved = await resolveHybridMusicStream(
      track,
      (query, limit) => this.searchTracks(query, limit, true),
      (status, badge) => {
        if (this.playGeneration !== gen) return;
        this.state.streamStatus = status;
        if (badge) this.state.streamBadge = badge;
        this.broadcastState();
      }
    );

    if (this.playGeneration !== gen) return this.getState();

    if (!resolved) {
      if (musicInlineVideoService.isActiveFor(this.state.track?.id)) return this.getState();
      this.state.isPlaying = false;
      this.state.streamStatus = "idle";
      this.state.streamBadge = undefined;
      this.broadcastState();
      throw new Error(
        "Não foi encontrada uma fonte de áudio disponível (HTTP ou Torrent FMHY) para esta faixa."
      );
    }

    this.activeStreamKind = resolved.kind;
    this.state.track = resolved.resolvedTrack;
    this.state.streamBadge = resolved.badge;
    this.state.streamStatus = "buffering";
    this.state.ready = true;
    void musicStore.recordRecentlyPlayed(resolved.resolvedTrack).catch(() => {});
    this.broadcastState();

    const started = await nativeAudioEngine.loadAndPlay(
      resolved.streamUrl,
      this.state.volume
    );
    if (this.playGeneration !== gen) return this.getState();

    if (!started) {
      await this.handlePlaybackFailover();
      return this.getState();
    }

    this.state.isPlaying = true;
    this.state.streamStatus = "streaming";
    this.broadcastState();
    return this.getState();
  }

  public async control(action: MusicControlAction): Promise<MusicPlayerState> {
    if (action === "next" && this.state.queue.length > 1 && this.state.track) {
      const idx =
        this.queuePosition >= 0
          ? this.queuePosition
          : this.state.queue.findIndex(
              (t) => t.id === (this.state.track?.catalogueId || this.state.track?.id)
            );
      if (this.state.shuffle) {
        const candidates = this.state.queue.filter((_, i) => i !== idx);
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        if (pick) return this.playTrack(pick, this.state.queue);
      }
      if (idx >= 0 && idx + 1 < this.state.queue.length) {
        return this.playTrack(this.state.queue[idx + 1], this.state.queue);
      }
    }
    if (action === "previous" && this.state.queue.length > 1 && this.state.track) {
      const idx =
        this.queuePosition >= 0
          ? this.queuePosition
          : this.state.queue.findIndex(
              (t) => t.id === (this.state.track?.catalogueId || this.state.track?.id)
            );
      if (idx > 0) {
        return this.playTrack(this.state.queue[idx - 1], this.state.queue);
      }
    }
    if (musicInlineVideoService.isActiveFor(this.state.track?.id)) {
      await musicInlineVideoService.playback(action);
      return this.getState();
    }
    const wasPlaying = this.state.isPlaying;
    if (action === "play" || (action === "toggle" && !wasPlaying)) {
      this.pausePipIfOpen();
    }
    if (
      action === "play" ||
      action === "pause" ||
      action === "toggle" ||
      action === "forward10" ||
      action === "rewind10"
    ) {
      await nativeAudioEngine.control(action);
    }
    return this.getState();
  }

  public async seek(timeSec: number): Promise<MusicPlayerState> {
    if (musicInlineVideoService.isActiveFor(this.state.track?.id)) {
      await musicInlineVideoService.playback("seek", timeSec);
      return this.getState();
    }
    await nativeAudioEngine.seek(timeSec);
    this.state.currentTimeSec = Math.max(0, timeSec);
    this.broadcastState();
    return this.getState();
  }

  public async setShuffle(enabled: boolean): Promise<MusicPlayerState> {
    this.state.shuffle = Boolean(enabled);
    this.broadcastState();
    return this.getState();
  }

  public async setAutoNext(enabled: boolean): Promise<MusicPlayerState> {
    this.state.autoNext = Boolean(enabled);
    this.broadcastState();
    return this.getState();
  }

  public async setVolume(volume: number): Promise<MusicPlayerState> {
    const clamped = await musicStore.setVolume(volume);
    this.state.volume = clamped;
    this.state.isMuted = clamped === 0;
    await nativeAudioEngine.setVolume(clamped);
    this.broadcastState();
    return this.getState();
  }

  public async searchTracks(query: string, limit = 16, throwOnError = false): Promise<MusicTrack[]> {
    const clean = query.trim();
    if (!clean) return [];
    try {
      const innerTubeTracks = await searchYtMusicInnerTube(clean, "songs", limit);
      if (innerTubeTracks.length > 0) return innerTubeTracks;
    } catch {
      // Fallback to HTML search below
    }
    try {
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(clean + " topic audio")}`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(15000),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      if (!res.ok) throw new Error(`Falha na busca de músicas (HTTP ${res.status}).`);
      const html = await res.text();
      return parseYoutubeTracks(readYoutubeInitialData(html), limit);
    } catch (error) {
      if (throwOnError) throw error;
      return [];
    }
  }

  public async getSection(section: MusicSectionId): Promise<{
    tracks: MusicTrack[];
    playlists: MusicPlaylist[];
  }> {
    const localPlaylists = await musicStore.getLocalPlaylists();
    if (section === "recent") {
      const recent = await musicStore.getRecentlyPlayed();
      return { tracks: recent, playlists: [] };
    }
    if (
      !this.state.isSignedIn &&
      (section === "library" ||
        section === "albums" ||
        section === "artists" ||
        section === "playlists")
    ) {
      return {
        tracks: [],
        playlists: section === "playlists" ? localPlaylists : [],
      };
    }
    const tracks = await this.searchTracks(SECTION_QUERIES[section], 16);
    return {
      tracks,
      playlists: section === "playlists" ? localPlaylists : [],
    };
  }

  public async getNativeLyricsFallback(trackId?: string): Promise<string> {
    if (!this.win || this.win.isDestroyed()) return "";
    const matchesTrack = () => !trackId || (
      this.state.track?.id === trackId &&
      new URL(this.win!.webContents.getURL()).searchParams.get("v") === trackId
    );
    try {
      if (!matchesTrack()) return "";
      const text = await this.win.webContents.executeJavaScript(
        YTMUSIC_SCRAPE_LYRICS_SCRIPT
      );
      return matchesTrack() && typeof text === "string" ? text : "";
    } catch {
      return "";
    }
  }

  public async openGoogleLogin(): Promise<{ isSignedIn: boolean }> {
    await this.ensureWindow();
    const loginWin = new BrowserWindow({
      width: 520,
      height: 680,
      title: "Conectar Conta Google — Cerberus Music",
      webPreferences: {
        partition: MUSIC_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await loginWin.loadURL(
      "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmusic.youtube.com%2F"
    );
    await new Promise<void>((resolve) => {
      loginWin.on("closed", () => resolve());
      loginWin.webContents.on("did-navigate", (_e, navUrl) => {
        if (navUrl.startsWith("https://music.youtube.com")) {
          this.state.isSignedIn = true;
          loginWin.close();
        }
      });
    });
    if (this.win && !this.win.isDestroyed()) {
      await this.win.loadURL(YTMUSIC_HOME).catch(() => {});
    }
    await this.syncFromWindow();
    return { isSignedIn: this.state.isSignedIn };
  }

  public async signOut(): Promise<{ isSignedIn: boolean }> {
    const ses = session.fromPartition(MUSIC_PARTITION);
    await ses.clearStorageData({ storages: ["cookies", "localstorage"] });
    this.state.isSignedIn = false;
    if (this.win && !this.win.isDestroyed()) {
      await this.win.loadURL(YTMUSIC_HOME).catch(() => {});
    }
    this.broadcastState();
    return { isSignedIn: false };
  }

  public dispose(): void {
    this.stopPolling();
    nativeAudioEngine.dispose();
    musicTorrentStreamer.dispose();
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
  }
}

export const ytMusicEngine = new YtMusicEngine();
