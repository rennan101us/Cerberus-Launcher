import { ipcRenderer } from "electron";
import type {
  MusicAlbum,
  MusicArtist,
  MusicControlAction,
  MusicInlineVideoBounds,
  MusicInlineVideoOptions,
  MusicMigrationProgress,
  MusicPlayerState,
  MusicPodcastChannel,
  MusicSectionId,
  MusicTrack,
  TransferPlatform,
  TransferSelection,
} from "../../types/ipc/music.ipc.types";

export const musicApi = {
  musicGetState: () => ipcRenderer.invoke("music:get-state"),
  musicControl: (action: MusicControlAction) =>
    ipcRenderer.invoke("music:control", action),
  musicSeek: (timeSec: number) => ipcRenderer.invoke("music:seek", timeSec),
  musicSetVolume: (volume: number) =>
    ipcRenderer.invoke("music:set-volume", volume),
  musicSetShuffle: (enabled: boolean) =>
    ipcRenderer.invoke("music:set-shuffle", enabled),
  musicSetAutoNext: (enabled: boolean) =>
    ipcRenderer.invoke("music:set-auto-next", enabled),
  musicSetMiniPlayerVisible: (visible: boolean) =>
    ipcRenderer.invoke("music:set-mini-player-visible", visible),
  musicToggleOverlaySwitcher: (focused?: boolean) =>
    ipcRenderer.invoke("music:toggle-overlay-switcher", focused),
  musicPlayTrack: (track: MusicTrack, queue?: MusicTrack[]) =>
    ipcRenderer.invoke("music:play-track", track, queue),
  musicPlayQuery: (query: string) =>
    ipcRenderer.invoke("music:play-query", query),
  musicSearch: (query: string) => ipcRenderer.invoke("music:search", query),
  musicGetSection: (section: MusicSectionId) =>
    ipcRenderer.invoke("music:get-section", section),
  musicGetLyrics: (track: MusicTrack) =>
    ipcRenderer.invoke("music:get-lyrics", track),
  musicGetMotionArtwork: (track: MusicTrack) =>
    ipcRenderer.invoke("music:get-motion-artwork", track),
  musicOpenGoogleLogin: () => ipcRenderer.invoke("music:open-google-login"),
  musicSignOut: () => ipcRenderer.invoke("music:sign-out"),
  musicGetLocalPlaylists: () =>
    ipcRenderer.invoke("music:get-local-playlists"),
  musicDeleteLocalPlaylist: (playlistId: string) =>
    ipcRenderer.invoke("music:delete-local-playlist", playlistId),
  musicRenamePlaylist: (playlistId: string, newTitle: string) =>
    ipcRenderer.invoke("music:rename-playlist", playlistId, newTitle),
  musicGetUserLibrary: () => ipcRenderer.invoke("music:get-user-library"),
  musicSaveTrack: (track: MusicTrack) =>
    ipcRenderer.invoke("music:save-track", track),
  musicRemoveTrack: (trackId: string) =>
    ipcRenderer.invoke("music:remove-track", trackId),
  musicRemoveRecentlyPlayed: (trackId: string) =>
    ipcRenderer.invoke("music:remove-recently-played", trackId),
  musicSaveAlbum: (album: MusicAlbum) =>
    ipcRenderer.invoke("music:save-album", album),
  musicRemoveAlbum: (albumId: string) =>
    ipcRenderer.invoke("music:remove-album", albumId),
  musicSaveArtist: (artist: MusicArtist) =>
    ipcRenderer.invoke("music:save-artist", artist),
  musicRemoveArtist: (artistId: string) =>
    ipcRenderer.invoke("music:remove-artist", artistId),
  musicCreatePlaylist: (title: string, initialTracks?: MusicTrack[]) =>
    ipcRenderer.invoke("music:create-playlist", title, initialTracks),
  musicAddTrackToPlaylist: (playlistId: string, track: MusicTrack) =>
    ipcRenderer.invoke("music:add-track-to-playlist", playlistId, track),
  musicAddTracksToPlaylist: (playlistId: string, tracks: MusicTrack[]) =>
    ipcRenderer.invoke("music:add-tracks-to-playlist", playlistId, tracks),
  musicRemoveTrackFromPlaylist: (playlistId: string, trackId: string) =>
    ipcRenderer.invoke("music:remove-track-from-playlist", playlistId, trackId),
  musicReorderPlaylist: (playlistId: string, orderedTrackIds: string[]) =>
    ipcRenderer.invoke("music:reorder-playlist", playlistId, orderedTrackIds),
  musicGetRecommendedArtists: () => ipcRenderer.invoke("music:get-recommended-artists"),
  musicGetNovidades: (page?: number) =>
    ipcRenderer.invoke("music:get-novidades", page),
  musicSearchPodcasts: (query: string) =>
    ipcRenderer.invoke("music:search-podcasts", query),
  musicDiscoverPodcasts: (page?: number, query?: string) =>
    ipcRenderer.invoke("music:discover-podcasts", page, query),
  musicGetSavedPodcasts: () =>
    ipcRenderer.invoke("music:get-saved-podcasts"),
  musicSavePodcast: (podcast: MusicPodcastChannel) =>
    ipcRenderer.invoke("music:save-podcast", podcast),
  musicRemovePodcast: (podcastId: string) =>
    ipcRenderer.invoke("music:remove-podcast", podcastId),
  musicGetPodcastDetails: (podcast: MusicPodcastChannel, page?: number) =>
    ipcRenderer.invoke("music:get-podcast-details", podcast, page),
  musicGetSavedPodcastsFeed: () =>
    ipcRenderer.invoke("music:get-saved-podcasts-feed"),
  musicGetArtistDetails: (artistName: string, artistId?: string) =>
    ipcRenderer.invoke("music:get-artist-details", artistName, artistId),
  musicGetAlbumDetails: (
    albumTitle: string,
    artistName: string,
    existingTracks?: MusicTrack[],
    albumId?: string
  ) =>
    ipcRenderer.invoke(
      "music:get-album-details",
      albumTitle,
      artistName,
      existingTracks,
      albumId
    ),
  musicGetSettings: () => ipcRenderer.invoke("music:get-settings"),
  musicUpdateSettings: (partial: Record<string, unknown>) =>
    ipcRenderer.invoke("music:update-settings", partial),
  musicClearCache: () => ipcRenderer.invoke("music:clear-cache"),
  musicGetStreamCacheStats: () =>
    ipcRenderer.invoke("music:get-stream-cache-stats"),
  musicClearStreamCache: () => ipcRenderer.invoke("music:clear-stream-cache"),
  musicGetRadios: () => ipcRenderer.invoke("music:get-radios"),
  musicGetRadioShelves: (page?: number) =>
    ipcRenderer.invoke("music:get-radio-shelves", page),
  musicMigratePlaylistUrl: (url: string) =>
    ipcRenderer.invoke("music:migrate-playlist-url", url),
  musicMigratePlaylistFile: (fileName: string, content: string) =>
    ipcRenderer.invoke("music:migrate-playlist-file", fileName, content),
  musicSyncLocalPlaylistToYtMusic: (playlistId: string) =>
    ipcRenderer.invoke("music:sync-local-playlist", playlistId),
  musicTransferStatus: (platform: TransferPlatform) =>
    ipcRenderer.invoke("music:transfer-status", platform),
  musicTransferConnect: (platform: TransferPlatform) =>
    ipcRenderer.invoke("music:transfer-connect", platform),
  musicTransferDisconnect: (platform: TransferPlatform) =>
    ipcRenderer.invoke("music:transfer-disconnect", platform),
  musicTransferSummary: (platform: TransferPlatform) =>
    ipcRenderer.invoke("music:transfer-summary", platform),
  musicTransferStart: (
    platform: TransferPlatform,
    selection: TransferSelection
  ) => ipcRenderer.invoke("music:transfer-start", platform, selection),
  musicInlineVideoNativeQuality: (action: "open" | "previous" | "next" | "select" | "close") =>
    ipcRenderer.invoke("music:inline-video-native-quality", action),
  musicInlineVideoTitle: () => ipcRenderer.invoke("music:inline-video-title"),
  musicInlineVideoQualities: () => ipcRenderer.invoke("music:inline-video-qualities"),
  musicSelectInlineVideoQuality: (quality: string) =>
    ipcRenderer.invoke("music:select-inline-video-quality", quality),
  musicOpenInlineVideo: (
    youtubeId: string,
    bounds: MusicInlineVideoBounds,
    options?: MusicInlineVideoOptions
  ) => ipcRenderer.invoke("music:open-inline-video", youtubeId, bounds, options),
  musicResizeInlineVideo: (bounds: MusicInlineVideoBounds) =>
    ipcRenderer.invoke("music:resize-inline-video", bounds),
  musicCloseInlineVideo: () => ipcRenderer.invoke("music:close-inline-video"),
  onMusicStateChanged: (cb: (state: MusicPlayerState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: MusicPlayerState
    ) => cb(state);
    ipcRenderer.on("music:state-changed", listener);
    return () => ipcRenderer.removeListener("music:state-changed", listener);
  },
  onMusicMigrationProgress: (cb: (progress: MusicMigrationProgress) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: MusicMigrationProgress
    ) => cb(progress);
    ipcRenderer.on("music:migration-progress", listener);
    return () =>
      ipcRenderer.removeListener("music:migration-progress", listener);
  },
  onMusicOpenVideoFullscreen: (
    cb: (payload: { id: string; title: string }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { id: string; title: string }
    ) => cb(payload);
    ipcRenderer.on("music:open-video-fullscreen", listener);
    return () =>
      ipcRenderer.removeListener("music:open-video-fullscreen", listener);
  },
};
