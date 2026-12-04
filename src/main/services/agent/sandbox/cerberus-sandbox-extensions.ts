import type {
  MacOSCompatibilityOptions,
} from "@types";
import type {
  MusicAlbum,
  MusicArtist,
  MusicControlAction,
  MusicPodcastChannel,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";
import type { CerberusPolicyMode } from "../harness/policy-engine.js";
import {
  CerberusGameFixActions,
  type GameConfigPatch,
} from "../tools/cerberus-game-fix-actions.js";
import {
  CerberusStorageActions,
  type RemovalMode,
} from "../tools/cerberus-storage-actions.js";
import {
  CerberusMusicActions,
  type MusicLibraryFilter,
  type MusicScreenTab,
} from "../tools/cerberus-music-actions.js";

export function buildCerberusSandboxExtensions(policyMode: CerberusPolicyMode = "balanced") {
  return {
    gameFix: Object.freeze({
      listConfigFiles: async (gameTitle: string, query?: string) =>
        CerberusGameFixActions.listConfigFiles(gameTitle, query),
      readConfigFile: async (gameTitle: string, filePath: string) =>
        CerberusGameFixActions.readConfigFile(gameTitle, filePath),
      editConfigFile: async (
        gameTitle: string,
        filePath: string,
        patch: GameConfigPatch,
        confirmed?: boolean
      ) =>
        CerberusGameFixActions.editConfigFile(gameTitle, filePath, patch, {
          confirmed,
          policyMode,
        }),
      restoreBackup: async (gameTitle: string, backupPath: string) =>
        CerberusGameFixActions.restoreConfigBackup(gameTitle, backupPath),
      setDllOverrides: async (
        gameTitle: string,
        overrides: Record<string, string> | string,
        options?: { scope?: "game" | "bottle"; confirmed?: boolean }
      ) =>
        CerberusGameFixActions.setDllOverrides(gameTitle, overrides, {
          scope: options?.scope,
          confirmed: options?.confirmed,
          policyMode,
        }),
      setLaunchOptionsAndEnv: async (
        gameTitle: string,
        patch: {
          launchOptions?: string | null;
          appendLaunchOptions?: string;
          envVars?: Record<string, string | null>;
          macOSCompatibility?: Partial<MacOSCompatibilityOptions>;
        },
        confirmed?: boolean
      ) =>
        CerberusGameFixActions.setLaunchOptionsAndEnv(gameTitle, patch, {
          confirmed,
          policyMode,
        }),
    }),

    storage: Object.freeze({
      getDiskInfo: async (targetPath?: string) =>
        CerberusStorageActions.getDiskInfo(targetPath),
      findLeftoverInstallers: async (gameTitleFilter?: string) =>
        CerberusStorageActions.findLeftoverInstallers(gameTitleFilter),
      deleteInstallers: async (
        targetPaths: string[],
        options?: { mode?: RemovalMode; confirmed?: boolean }
      ) => CerberusStorageActions.deleteInstallers(targetPaths, options),
      uninstallGame: async (
        gameTitle: string,
        options?: {
          mode?: RemovalMode;
          deleteSaves?: boolean;
          removeFromLibrary?: boolean;
          confirmed?: boolean;
        }
      ) => CerberusStorageActions.uninstallGame(gameTitle, options),
    }),

    music: Object.freeze({
      // Player
      getState: async () => CerberusMusicActions.getPlayerState(),
      control: async (action: MusicControlAction) =>
        CerberusMusicActions.controlPlayer(action),
      playQuery: async (query: string) => CerberusMusicActions.playQuery(query),
      playTrack: async (track: MusicTrack, queue?: MusicTrack[]) =>
        CerberusMusicActions.playTrack(track, queue),
      seek: async (timeSec: number) => CerberusMusicActions.seek(timeSec),
      setVolume: async (volume: number) => CerberusMusicActions.setVolume(volume),
      setShuffle: async (enabled: boolean) => CerberusMusicActions.setShuffle(enabled),
      setAutoNext: async (enabled: boolean) => CerberusMusicActions.setAutoNext(enabled),
      setMiniPlayerVisible: async (visible: boolean) =>
        CerberusMusicActions.setMiniPlayerVisible(visible),
      getLyrics: async (track?: MusicTrack) => CerberusMusicActions.getLyrics(track),

      // Library read & write
      getLibrary: async () => CerberusMusicActions.getUserLibrary(),
      searchTracks: async (query: string, limit?: number) =>
        CerberusMusicActions.searchTracks(query, limit),
      saveTrack: async (track: MusicTrack) => CerberusMusicActions.saveTrack(track),
      removeTrack: async (trackId: string) => CerberusMusicActions.removeTrack(trackId),
      saveAlbum: async (album: MusicAlbum) => CerberusMusicActions.saveAlbum(album),
      removeAlbum: async (albumId: string) => CerberusMusicActions.removeAlbum(albumId),
      saveArtist: async (artist: MusicArtist) => CerberusMusicActions.saveArtist(artist),
      removeArtist: async (artistId: string) => CerberusMusicActions.removeArtist(artistId),
      createPlaylist: async (title: string, initialTracks?: MusicTrack[]) =>
        CerberusMusicActions.createPlaylist(title, initialTracks),
      deletePlaylist: async (playlistId: string) =>
        CerberusMusicActions.deletePlaylist(playlistId),
      addTrackToPlaylist: async (playlistId: string, track: MusicTrack) =>
        CerberusMusicActions.addTrackToPlaylist(playlistId, track),
      removeTrackFromPlaylist: async (playlistId: string, trackId: string) =>
        CerberusMusicActions.removeTrackFromPlaylist(playlistId, trackId),

      // Artists, Albums, Podcasts, Radios & Novidades
      getArtistDetails: async (artistName: string, artistId?: string) =>
        CerberusMusicActions.getArtistDetails(artistName, artistId),
      getAlbumDetails: async (albumTitle: string, artistName: string, albumId?: string) =>
        CerberusMusicActions.getAlbumDetails(albumTitle, artistName, albumId),
      getRecommendedArtists: async () => CerberusMusicActions.getRecommendedArtists(),
      getNovidades: async (page?: number) => CerberusMusicActions.getNovidades(page),
      getRadios: async (page?: number) => CerberusMusicActions.getRadios(page),
      searchPodcasts: async (query: string) => CerberusMusicActions.searchPodcasts(query),
      discoverPodcasts: async (page?: number, query?: string) =>
        CerberusMusicActions.discoverPodcasts(page, query),
      getSavedPodcastsFeed: async () => CerberusMusicActions.getSavedPodcastsFeed(),
      savePodcast: async (podcast: MusicPodcastChannel) =>
        CerberusMusicActions.savePodcast(podcast),
      removePodcast: async (podcastId: string) =>
        CerberusMusicActions.removePodcast(podcastId),

      // Settings & UI Navigation
      getSettings: async () => CerberusMusicActions.getSettings(),
      updateSettings: async (partial: Record<string, unknown>) =>
        CerberusMusicActions.updateSettings(partial),
      openScreen: async (options?: { tab?: MusicScreenTab; filter?: MusicLibraryFilter }) =>
        CerberusMusicActions.openScreen(options),
    }),
  };
}
