import { createMusicGenreFilter } from "@main/services/music/music-genre-filter";
import { getRecommendedArtists } from "@main/services/music/artist-recommendations";
import { searchDeezerTracks } from "@main/services/music/deezer-catalogue";
import { BrowserWindow, ipcMain } from "electron";
import type {
  MusicAlbum,
  MusicArtist,
  MusicControlAction,
  MusicInlineVideoBounds,
  MusicInlineVideoOptions,
  MusicPodcastChannel,
  MusicSectionId,
  MusicTrack,
  TransferPlatform,
  TransferSelection,
} from "../../../types/ipc/music.ipc.types";
import { fetchTrackLyrics } from "@main/services/music/lyrics-service";
import { fetchOriginalMotionArtwork } from "@main/services/music/motion-artwork-service";
import { musicInlineVideoService } from "@main/services/music/music-inline-video-service";
import { musicStore } from "@main/services/music/music-store";
import { miniPlayerOverlay } from "@main/services/music/mini-player-overlay";
import { musicTorrentStreamer } from "@main/services/music/torrent/music-torrent-streamer";
import { ytMusicEngine } from "@main/services/music/ytmusic-engine";
import {
  getNovidadesPage,
  getRadioShelvesPage,
} from "@main/services/music/music-feed-service";
import {
  discoverPodcastsPage,
  getPodcastDetails,
  getSavedPodcastsFeed,
} from "@main/services/music/podcast-discovery-service";
import {
  clearMusicCatalogCache,
  getAlbumDetails,
  getArtistDetails,
  getPersonalizedRadios,
  getUnifiedUserLibrary,
  searchPodcasts,
} from "@main/services/music/ytmusic-catalog-service";
import {
  migratePlaylistFromFile,
  migratePlaylistFromUrl,
  syncLocalPlaylistToYtMusic,
} from "@main/services/music/migrator/playlist-migrator";
import {
  connectTransferSource,
  disconnectTransferSource,
  getTransferConnectorStatus,
  getTransferSummary,
  startAccountTransfer,
} from "@main/services/music/migrator/transfer-orchestrator";

ipcMain.handle("music:get-state", async () => {
  await ytMusicEngine.hydratePersistedState();
  return ytMusicEngine.getState();
});

ipcMain.handle("music:control", (_e, action: MusicControlAction) =>
  ytMusicEngine.control(action)
);

ipcMain.handle("music:seek", (_e, timeSec: number) =>
  ytMusicEngine.seek(timeSec)
);

ipcMain.handle("music:set-volume", (_e, volume: number) =>
  ytMusicEngine.setVolume(volume)
);

ipcMain.handle("music:set-shuffle", (_e, enabled: boolean) =>
  ytMusicEngine.setShuffle(enabled)
);

ipcMain.handle("music:set-auto-next", (_e, enabled: boolean) =>
  ytMusicEngine.setAutoNext(enabled)
);

ipcMain.handle("music:set-mini-player-visible", (_e, visible: boolean) =>
  miniPlayerOverlay.setVisible(visible)
);

ipcMain.handle("music:toggle-overlay-switcher", async (_event, focused?: boolean) => {
  if (focused === true) {
    const { toggleFocusedMiniPlayer } = await import("@main/services/music/mini-player-controller");
    await toggleFocusedMiniPlayer();
    return;
  }
  await miniPlayerOverlay.setVisible(true);
});

ipcMain.handle(
  "music:play-track",
  (_e, track: MusicTrack, queue?: MusicTrack[]) =>
    ytMusicEngine.playTrack(track, queue)
);

ipcMain.handle("music:play-query", async (_e, query: string) => {
  const results = await ytMusicEngine.searchTracks(query, 8);
  if (results.length === 0) return ytMusicEngine.getState();
  return ytMusicEngine.playTrack(results[0], results);
});

ipcMain.handle("music:search", async (_e, query: string) => {
  const deezer = await searchDeezerTracks(query, 20).catch(() => []);
  const filter = await createMusicGenreFilter();
  return filter.items(deezer.length > 0 ? deezer : await ytMusicEngine.searchTracks(query, 16));
});

ipcMain.handle("music:get-section", async (_e, section: MusicSectionId) => {
  const [data, filter] = await Promise.all([ytMusicEngine.getSection(section), createMusicGenreFilter()]);
  return { tracks: await filter.items(data.tracks), playlists: await filter.playlists(data.playlists) };
});

ipcMain.handle("music:get-lyrics", (_e, track: MusicTrack) =>
  fetchTrackLyrics(track, () => ytMusicEngine.getNativeLyricsFallback(track.id))
);

ipcMain.handle("music:get-motion-artwork", (_e, track: MusicTrack) =>
  fetchOriginalMotionArtwork(track)
);

ipcMain.handle("music:open-google-login", () =>
  ytMusicEngine.openGoogleLogin()
);

ipcMain.handle("music:sign-out", () => ytMusicEngine.signOut());

ipcMain.handle("music:get-local-playlists", async () =>
  (await createMusicGenreFilter()).playlists(await musicStore.getLocalPlaylists())
);

ipcMain.handle("music:delete-local-playlist", (_e, playlistId: string) =>
  musicStore.deleteLocalPlaylist(playlistId)
);

ipcMain.handle(
  "music:rename-playlist",
  (_e, playlistId: string, newTitle: string) =>
    musicStore.renameLocalPlaylist(playlistId, newTitle)
);

ipcMain.handle("music:get-user-library", async () => {
  const [library, filter] = await Promise.all([getUnifiedUserLibrary(), createMusicGenreFilter()]);
  const [tracks, albums, artists, playlists, recentlyPlayed] = await Promise.all([
    filter.items(library.tracks),
    filter.albums(library.albums),
    filter.items(library.artists.map((artist) => ({ ...artist, artist: artist.name }))),
    filter.playlists(library.playlists),
    filter.items(library.recentlyPlayed),
  ]);
  return { tracks, albums, artists, playlists, recentlyPlayed };
});

ipcMain.handle("music:save-track", (_e, track: MusicTrack) =>
  musicStore.saveTrack(track)
);

ipcMain.handle("music:remove-track", async (_e, trackId: string) => {
  await musicStore.hideYtId(trackId);
  return musicStore.removeTrack(trackId);
});

ipcMain.handle("music:remove-recently-played", (_e, trackId: string) =>
  musicStore.removeRecentlyPlayed(trackId)
);

ipcMain.handle("music:save-album", (_e, album: MusicAlbum) =>
  musicStore.saveAlbum(album)
);

ipcMain.handle("music:remove-album", async (_e, albumId: string) => {
  await musicStore.hideYtId(albumId);
  return musicStore.removeAlbum(albumId);
});

ipcMain.handle("music:save-artist", (_e, artist: MusicArtist) =>
  musicStore.saveArtist(artist)
);

ipcMain.handle("music:remove-artist", async (_e, artistId: string) => {
  await musicStore.hideYtId(artistId);
  return musicStore.removeArtist(artistId);
});

ipcMain.handle(
  "music:create-playlist",
  (_e, title: string, initialTracks?: MusicTrack[]) =>
    musicStore.createLocalPlaylist(title, initialTracks)
);

ipcMain.handle(
  "music:add-track-to-playlist",
  (_e, playlistId: string, track: MusicTrack) =>
    musicStore.appendTrackToLocalPlaylist(playlistId, track)
);

ipcMain.handle(
  "music:add-tracks-to-playlist",
  (_e, playlistId: string, tracks: MusicTrack[]) =>
    musicStore.appendTracksToLocalPlaylist(playlistId, tracks)
);

ipcMain.handle(
  "music:remove-track-from-playlist",
  (_e, playlistId: string, trackId: string) =>
    musicStore.removeTrackFromLocalPlaylist(playlistId, trackId)
);

ipcMain.handle(
  "music:reorder-playlist",
  (_e, playlistId: string, orderedTrackIds: string[]) =>
    musicStore.reorderLocalPlaylistTracks(playlistId, orderedTrackIds)
);

ipcMain.handle("music:get-recommended-artists", async () => {
  const [data, filter] = await Promise.all([getRecommendedArtists(), createMusicGenreFilter()]);
  const artists = await filter.items(data.artists.map((artist) => ({ ...artist, artist: artist.name })));
  return { ...data, artists };
});

ipcMain.handle("music:get-novidades", async (_e, page?: number) => {
  const [categories, filter] = await Promise.all([getNovidadesPage(page ?? 0), createMusicGenreFilter()]);
  const filtered = await Promise.all(categories.filter((category) => !filter.matches(category.title))
    .map(async (category) => ({
      ...category,
      tracks: category.tracks && await filter.items(category.tracks),
      albums: category.albums && await filter.albums(category.albums),
      videos: category.videos && await filter.items(category.videos),
    })));
  return filtered.filter((category) => category.tracks?.length || category.albums?.length || category.videos?.length);
});

ipcMain.handle("music:search-podcasts", (_e, query: string) =>
  searchPodcasts(query, 16)
);

ipcMain.handle("music:discover-podcasts", async (_e, page?: number, query?: string) => {
  const settings = await musicStore.getSettings();
  return discoverPodcastsPage(page ?? 0, query, settings.blockPoliticalPodcasts);
});

ipcMain.handle("music:get-saved-podcasts", () =>
  musicStore.getSavedPodcasts()
);

ipcMain.handle("music:save-podcast", (_e, podcast: MusicPodcastChannel) =>
  musicStore.savePodcast(podcast)
);

ipcMain.handle("music:remove-podcast", (_e, podcastId: string) =>
  musicStore.removePodcast(podcastId)
);

ipcMain.handle(
  "music:get-podcast-details",
  (_e, podcast: MusicPodcastChannel, page?: number) =>
    getPodcastDetails(podcast, page ?? 0)
);

ipcMain.handle("music:get-saved-podcasts-feed", async () => {
  const saved = await musicStore.getSavedPodcasts();
  return getSavedPodcastsFeed(saved);
});

ipcMain.handle("music:get-artist-details", async (_e, artistName: string, artistId?: string) => {
  const [data, filter] = await Promise.all([getArtistDetails(artistName, artistId), createMusicGenreFilter()]);
  return {
    ...data,
    topTracks: await filter.items(data.topTracks),
    albums: await filter.albums(data.albums),
    videos: await filter.items(data.videos),
    liveShows: await filter.items(data.liveShows),
    similarArtists: data.similarArtists && await filter.items(data.similarArtists.map((artist) => ({ ...artist, artist: artist.name }))),
  };
});

ipcMain.handle(
  "music:get-album-details",
  async (_e, albumTitle: string, artistName: string, existingTracks?: MusicTrack[], albumId?: string) => {
    const [album, filter] = await Promise.all([
      getAlbumDetails(albumTitle, artistName, existingTracks, albumId),
      createMusicGenreFilter(),
    ]);
    return { ...album, tracks: album.tracks && await filter.items(album.tracks) };
  }
);

ipcMain.handle("music:get-settings", () => musicStore.getSettings());

ipcMain.handle(
  "music:update-settings",
  async (_e, partial: Record<string, unknown>) => {
    const next = await musicStore.updateSettings(partial);
    if (typeof next.torrentCacheLimitMb === "number") {
      musicTorrentStreamer.setCacheLimitMb(next.torrentCacheLimitMb);
    }
    await miniPlayerOverlay.refreshSettings(next);
    return next;
  }
);

ipcMain.handle("music:clear-cache", () => {
  clearMusicCatalogCache();
  return true;
});

ipcMain.handle("music:get-stream-cache-stats", () =>
  musicTorrentStreamer.getCacheStats()
);

ipcMain.handle("music:clear-stream-cache", () =>
  musicTorrentStreamer.clearCache()
);

ipcMain.handle("music:get-radios", async () => (await createMusicGenreFilter()).items(await getPersonalizedRadios()));

ipcMain.handle("music:get-radio-shelves", async (_e, page?: number) => {
  const [shelves, filter] = await Promise.all([getRadioShelvesPage(page ?? 0), createMusicGenreFilter()]);
  return Promise.all(shelves.map(async (shelf) => ({
    ...shelf,
    tracks: filter.matches(shelf.title) ? [] : await filter.items(shelf.tracks),
  })));
});

ipcMain.handle("music:migrate-playlist-url", (_e, url: string) =>
  migratePlaylistFromUrl(url)
);

ipcMain.handle(
  "music:migrate-playlist-file",
  (_e, fileName: string, content: string) =>
    migratePlaylistFromFile(fileName, content)
);

ipcMain.handle("music:sync-local-playlist", (_e, playlistId: string) =>
  syncLocalPlaylistToYtMusic(playlistId)
);

ipcMain.handle("music:transfer-status", (_e, platform: TransferPlatform) =>
  getTransferConnectorStatus(platform)
);

ipcMain.handle("music:transfer-connect", (_e, platform: TransferPlatform) =>
  connectTransferSource(platform)
);

ipcMain.handle("music:transfer-disconnect", (_e, platform: TransferPlatform) =>
  disconnectTransferSource(platform)
);

ipcMain.handle("music:transfer-summary", (_e, platform: TransferPlatform) =>
  getTransferSummary(platform)
);

ipcMain.handle(
  "music:transfer-start",
  (_e, platform: TransferPlatform, selection: TransferSelection) =>
    startAccountTransfer(platform, selection)
);

ipcMain.handle(
  "music:open-inline-video",
  (
    event,
    youtubeId: string,
    bounds: MusicInlineVideoBounds,
    options?: MusicInlineVideoOptions
  ) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    return musicInlineVideoService.open(win, youtubeId, bounds, options);
  }
);

ipcMain.handle(
  "music:resize-inline-video",
  (_e, bounds: MusicInlineVideoBounds) =>
    musicInlineVideoService.setBounds(bounds)
);

ipcMain.handle("music:close-inline-video", () =>
  musicInlineVideoService.close()
);

ipcMain.handle("music:inline-video-title", () => musicInlineVideoService.getTitle());
ipcMain.handle("music:inline-video-qualities", async () => (await musicInlineVideoService.getVideoInfo()).qualities);
ipcMain.handle("music:select-inline-video-quality", (_e, quality: string) => musicInlineVideoService.selectQuality(quality));

ipcMain.handle("music:inline-video-native-quality", (_e, action) => musicInlineVideoService.nativeQuality(action));
