import type {
  MusicAlbum,
  MusicArtist,
  MusicControlAction,
  MusicPodcastChannel,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";

export type MusicScreenTab = "library" | "radios" | "podcasts" | "novidades";
export type MusicLibraryFilter = "continue" | "playlists" | "artists" | "albums" | "tracks";

export class CerberusMusicActions {
  // ── Player ───────────────────────────────────────────────────────────────

  public static async getPlayerState() {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    await ytMusicEngine.hydratePersistedState();
    const state = ytMusicEngine.getState();
    return {
      isPlaying: state.isPlaying,
      streamStatus: state.streamStatus ?? "idle",
      track: state.track
        ? { id: state.track.id, title: state.track.title, artist: state.track.artist, album: state.track.album }
        : null,
      currentTimeSec: state.currentTimeSec,
      durationSec: state.durationSec,
      volume: state.volume,
      shuffle: Boolean(state.shuffle),
      autoNext: Boolean(state.autoNext),
      queueCount: state.queue.length,
      queuePreview: state.queue.slice(0, 8).map((t) => ({ id: t.id, title: t.title, artist: t.artist })),
    };
  }

  public static async controlPlayer(action: MusicControlAction) {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    const next = await ytMusicEngine.control(action);
    return { ok: true, isPlaying: next.isPlaying, track: next.track?.title ?? null };
  }

  public static async playQuery(query: string) {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    const results = await ytMusicEngine.searchTracks(query, 10);
    if (results.length === 0) {
      return { ok: false, message: `Nenhuma música encontrada para "${query}".` };
    }
    await ytMusicEngine.playTrack(results[0], results.slice(1));
    return {
      ok: true,
      playing: { id: results[0].id, title: results[0].title, artist: results[0].artist },
      queuedCount: results.length - 1,
      message: `Tocando "${results[0].title}" de ${results[0].artist}.`,
    };
  }

  public static async playTrack(track: MusicTrack, queue?: MusicTrack[]) {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    await ytMusicEngine.playTrack(track, queue);
    return { ok: true, playing: { id: track.id, title: track.title, artist: track.artist } };
  }

  public static async seek(timeSec: number) {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    await ytMusicEngine.seek(Math.max(0, Number(timeSec) || 0));
    return { ok: true, currentTimeSec: Math.max(0, Number(timeSec) || 0) };
  }

  public static async setVolume(volume: number) {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    const clamped = Math.max(0, Math.min(100, Math.round(Number(volume) || 0)));
    await ytMusicEngine.setVolume(clamped);
    return { ok: true, volume: clamped };
  }

  public static async setShuffle(enabled: boolean) {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    await ytMusicEngine.setShuffle(Boolean(enabled));
    return { ok: true, shuffle: Boolean(enabled) };
  }

  public static async setAutoNext(enabled: boolean) {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    await ytMusicEngine.setAutoNext(Boolean(enabled));
    return { ok: true, autoNext: Boolean(enabled) };
  }

  public static async setMiniPlayerVisible(visible: boolean) {
    const { miniPlayerOverlay } = await import("@main/services/music/mini-player-overlay");
    await miniPlayerOverlay.setVisible(Boolean(visible));
    return { ok: true, visible: Boolean(visible) };
  }

  public static async getLyrics(track?: MusicTrack) {
    const { fetchTrackLyrics } = await import("@main/services/music/lyrics-service");
    let target = track;
    if (!target) {
      const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
      target = ytMusicEngine.getState().track ?? undefined;
    }
    if (!target) return { ok: false, lyrics: "", message: "Nenhuma música tocando ou informada." };
    const res = await fetchTrackLyrics(target);
    return { ok: Boolean(res?.plainText || res?.lines?.length), track: target.title, ...res };
  }

  // ── Library Read & Write ─────────────────────────────────────────────────

  public static async getUserLibrary() {
    const { getUnifiedUserLibrary } = await import("@main/services/music/ytmusic-catalog-service");
    const { musicStore } = await import("@main/services/music/music-store");
    const [lib, savedPodcasts] = await Promise.all([
      getUnifiedUserLibrary(),
      musicStore.getSavedPodcasts(),
    ]);
    return {
      tracksCount: lib.tracks.length,
      albumsCount: lib.albums.length,
      artistsCount: lib.artists.length,
      playlistsCount: lib.playlists.length,
      podcastsCount: savedPodcasts.length,
      tracks: lib.tracks.slice(0, 30),
      albums: lib.albums.slice(0, 20),
      artists: lib.artists.slice(0, 20),
      playlists: lib.playlists.slice(0, 20),
      podcasts: savedPodcasts.slice(0, 20),
    };
  }

  public static async searchTracks(query: string, limit = 12) {
    const { ytMusicEngine } = await import("@main/services/music/ytmusic-engine");
    return ytMusicEngine.searchTracks(query, Math.min(25, Math.max(1, limit)));
  }

  public static async saveTrack(track: MusicTrack) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.saveTrack(track);
    return { ok: true, message: `Música "${track.title}" salva na biblioteca.` };
  }

  public static async removeTrack(trackId: string) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.hideYtId(trackId);
    await musicStore.removeTrack(trackId);
    return { ok: true, message: `Música removida da biblioteca.` };
  }

  public static async saveAlbum(album: MusicAlbum) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.saveAlbum(album);
    return { ok: true, message: `Álbum "${album.title}" salvo na biblioteca.` };
  }

  public static async removeAlbum(albumId: string) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.hideYtId(albumId);
    await musicStore.removeAlbum(albumId);
    return { ok: true, message: `Álbum removido da biblioteca.` };
  }

  public static async saveArtist(artist: MusicArtist) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.saveArtist(artist);
    return { ok: true, message: `Artista "${artist.name}" salvo na biblioteca.` };
  }

  public static async removeArtist(artistId: string) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.hideYtId(artistId);
    await musicStore.removeArtist(artistId);
    return { ok: true, message: `Artista removido da biblioteca.` };
  }

  public static async createPlaylist(title: string, initialTracks?: MusicTrack[]) {
    const { musicStore } = await import("@main/services/music/music-store");
    const playlist = await musicStore.createLocalPlaylist(title, initialTracks);
    return { ok: true, playlist };
  }

  public static async deletePlaylist(playlistId: string) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.deleteLocalPlaylist(playlistId);
    return { ok: true, message: `Playlist removida.` };
  }

  public static async addTrackToPlaylist(playlistId: string, track: MusicTrack) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.appendTrackToLocalPlaylist(playlistId, track);
    return { ok: true, message: `"${track.title}" adicionada à playlist.` };
  }

  public static async removeTrackFromPlaylist(playlistId: string, trackId: string) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.removeTrackFromLocalPlaylist(playlistId, trackId);
    return { ok: true, message: `Faixa removida da playlist.` };
  }

  // ── Artists, Albums, Podcasts, Radios & Novidades ────────────────────────

  public static async getArtistDetails(artistName: string, artistId?: string) {
    const { getArtistDetails } = await import("@main/services/music/ytmusic-catalog-service");
    return getArtistDetails(artistName, artistId);
  }

  public static async getAlbumDetails(albumTitle: string, artistName: string, albumId?: string) {
    const { getAlbumDetails } = await import("@main/services/music/ytmusic-catalog-service");
    return getAlbumDetails(albumTitle, artistName, undefined, albumId);
  }

  public static async getRecommendedArtists() {
    const { getRecommendedArtists } = await import("@main/services/music/artist-recommendations");
    return getRecommendedArtists();
  }

  public static async getNovidades(page = 0) {
    const { getNovidadesPage } = await import("@main/services/music/music-feed-service");
    return getNovidadesPage(page);
  }

  public static async getRadios(page?: number) {
    if (typeof page === "number") {
      const { getRadioShelvesPage } = await import("@main/services/music/music-feed-service");
      return getRadioShelvesPage(page);
    }
    const { getPersonalizedRadios } = await import("@main/services/music/ytmusic-catalog-service");
    return getPersonalizedRadios();
  }

  public static async searchPodcasts(query: string) {
    const { searchPodcasts } = await import("@main/services/music/ytmusic-catalog-service");
    return searchPodcasts(query, 12);
  }

  public static async discoverPodcasts(page = 0, query?: string) {
    const { discoverPodcastsPage } = await import("@main/services/music/podcast-discovery-service");
    const { musicStore } = await import("@main/services/music/music-store");
    const settings = await musicStore.getSettings();
    return discoverPodcastsPage(page, query, settings.blockPoliticalPodcasts);
  }

  public static async getSavedPodcastsFeed() {
    const { getSavedPodcastsFeed } = await import("@main/services/music/podcast-discovery-service");
    const { musicStore } = await import("@main/services/music/music-store");
    const saved = await musicStore.getSavedPodcasts();
    return getSavedPodcastsFeed(saved);
  }

  public static async savePodcast(podcast: MusicPodcastChannel) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.savePodcast(podcast);
    return { ok: true, message: `Podcast "${podcast.name}" salvo.` };
  }

  public static async removePodcast(podcastId: string) {
    const { musicStore } = await import("@main/services/music/music-store");
    await musicStore.removePodcast(podcastId);
    return { ok: true, message: `Podcast removido.` };
  }

  public static async getSettings() {
    const { musicStore } = await import("@main/services/music/music-store");
    return musicStore.getSettings();
  }

  public static async updateSettings(partial: Record<string, unknown>) {
    const { musicStore } = await import("@main/services/music/music-store");
    const next = await musicStore.updateSettings(partial);
    const { miniPlayerOverlay } = await import("@main/services/music/mini-player-overlay");
    await miniPlayerOverlay.refreshSettings(next).catch(() => {});
    return next;
  }

  /** Navega a tela de Música do Big Picture para uma aba/filtro específico quando solicitado. */
  public static async openScreen(options?: { tab?: MusicScreenTab; filter?: MusicLibraryFilter }) {
    const { WindowManager } = await import("@main/services/window-manager");
    const win = WindowManager.mainWindow;
    if (!win || win.isDestroyed()) {
      return { ok: false, message: "Janela principal do Big Picture não está ativa." };
    }
    const detail = JSON.stringify({
      tab: options?.tab ?? "library",
      filter: options?.filter,
    });
    await win.webContents.executeJavaScript(`
      (() => {
        const detail = ${detail};
        window.__cerberusPendingMusicNav = detail;
        if (!String(window.location.hash || "").startsWith("#/music")) {
          window.location.hash = "#/music";
        }
        window.dispatchEvent(new CustomEvent("cerberus:music-navigate", { detail }));
      })();
    `);
    win.show();
    return {
      ok: true,
      message: `Tela de Música aberta (${options?.tab ?? "library"}${options?.filter ? ` / ${options.filter}` : ""}).`,
    };
  }
}
