import type { MusicGenre } from "../../shared/music-genres";

export type MusicSectionId =
  | "recent"
  | "library"
  | "playlists"
  | "artists"
  | "albums"
  | "radios"
  | "podcasts"
  | "new"
  | "recommended";

export interface MusicNovidadesCategory {
  id: string;
  title: string;
  subtitle?: string;
  kind: "tracks" | "albums" | "videos";
  tracks?: MusicTrack[];
  albums?: MusicAlbum[];
  videos?: MusicArtistVideo[];
}

export interface MusicRadioShelf {
  id: string;
  title: string;
  tracks: MusicTrack[];
}

export interface MusicPodcastChannel {
  id: string;
  name: string;
  author: string;
  artworkUrl: string;
  country?: string;
  category: "games" | "geek" | "anime" | "mesacast";
  feedUrl?: string;
  channelQuery?: string;
  savedAt?: number;
}

export interface MusicPodcastEpisode {
  id: string;
  podcastId: string;
  podcastName: string;
  title: string;
  artworkUrl: string;
  durationSec: number;
  publishedAt?: string;
  format: "audio" | "video";
  videoUrl?: string;
  audioUrl?: string;
}

export interface MusicPodcastShelf {
  id: string;
  title: string;
  podcasts: MusicPodcastChannel[];
}

export interface MusicPodcastDetails {
  podcast: MusicPodcastChannel;
  audioEpisodes: MusicPodcastEpisode[];
  videoEpisodes: MusicPodcastEpisode[];
  hasMoreAudio: boolean;
  hasMoreVideo: boolean;
  partialWarning?: string;
}

export interface MusicArtistVideo {
  id: string;
  title: string;
  artist: string;
  views?: string;
  thumbnailUrl: string;
  url: string;
}

export interface MusicArtistDetails {
  id: string;
  name: string;
  artworkUrl: string;
  bannerUrl: string;
  monthlyListeners?: string;
  topTracks: MusicTrack[];
  albums: MusicAlbum[];
  videos: MusicArtistVideo[];
  liveShows: MusicArtistVideo[];
  similarArtists?: MusicArtist[];
  catalogueComplete?: boolean;
  catalogueSource?: string;
}

export interface MusicInlineVideoBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MusicInlineVideoOptions {
  startSec?: number;
  muted?: boolean;
  headerControls?: boolean;
  startPlaying?: boolean;
}

export interface MusicSettings {
  miniPlayerOpacityMode: "both" | "panels-only";
  integratedSoundwaveMode: boolean;
  blockPoliticalPodcasts: boolean;
  blockedGenres?: MusicGenre[];
  highlightColor?: string;
  torrentCacheLimitMb?: number;
}

export interface MusicStreamCacheStats {
  usedBytes: number;
  limitBytes: number;
  fileCount: number;
}

export interface MusicTrackStreamInfo {
  provider: string;
  format: "FLAC" | "MP3" | "M4A" | "OGG" | "OPUS" | "WAV" | "DIRECT";
  bitrateKbps?: number;
  seeders?: number;
  infoHash?: string;
  fromCache?: boolean;
}

export type MusicEntityKind = "playlist" | "album" | "artist" | "song";

export interface MusicAlbum {
  genres?: string[];
  id: string;
  title: string;
  artist: string;
  artworkUrl: string;
  year?: string;
  tracks?: MusicTrack[];
  savedAt?: number;
  catalogueComplete?: boolean;
}

export interface MusicArtist {
  id: string;
  name: string;
  artworkUrl: string;
  savedAt?: number;
}

export interface MusicArtistRecommendations {
  artists: MusicArtist[];
  seedCount: number;
  googleSignalsUsed: boolean;
  warning?: string;
}

export interface MusicUserLibrary {
  tracks: MusicTrack[];
  albums: MusicAlbum[];
  artists: MusicArtist[];
  playlists: MusicPlaylist[];
  recentlyPlayed: MusicTrack[];
}

export interface MusicTrack {
  genres?: string[];
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  artworkUrl: string;
  motionArtworkUrl?: string | null;
  source?: "torrent" | "direct" | "ytmusic" | "local" | "catalogue";
  catalogueId?: string;
  artistId?: string;
  albumId?: string;
  isNew?: boolean;
  releaseDate?: string;
  playedAt?: number;
  savedAt?: number;
  streamInfo?: MusicTrackStreamInfo;
}

export interface MusicPlaylist {
  id: string;
  title: string;
  subtitle?: string;
  artworkUrl: string;
  trackCount?: number;
  source: "ytmusic" | "local";
  sourcePlatform?: "spotify" | "deezer" | "apple" | "soundcloud" | "csv" | "m3u" | "ytmusic";
  tracks?: MusicTrack[];
  createdAt?: number;
}

export interface MusicLyricLine {
  timeSec: number;
  text: string;
}

export interface MusicLyricsResult {
  trackId: string;
  synced: boolean;
  lines: MusicLyricLine[];
  plainText?: string;
  source: "lrclib" | "ytmusic" | "none";
}

export interface MusicPlayerState {
  ready: boolean;
  isSignedIn: boolean;
  isPlaying: boolean;
  shuffle?: boolean;
  autoNext?: boolean;
  currentTimeSec: number;
  durationSec: number;
  volume: number;
  isMuted: boolean;
  streamStatus?:
    | "idle"
    | "resolving"
    | "searching-torrent"
    | "connecting-peers"
    | "buffering"
    | "streaming";
  streamBadge?: string;
  track: MusicTrack | null;
  queue: MusicTrack[];
}

export interface MusicMigrationProgress {
  jobId: string;
  sourcePlatform: "spotify" | "deezer" | "apple" | "soundcloud" | "csv" | "m3u";
  entityKind?: MusicEntityKind;
  playlistTitle: string;
  localPlaylistId: string;
  status: "running" | "completed" | "partial" | "error";
  resolved: number;
  total: number;
  matchedCount: number;
  importedCount?: number;
  sourceTotal?: number;
  sourceComplete?: boolean;
  sourceWarning?: string;
  unmatched: Array<{ title: string; artist: string; position?: number; reason?: string }>;
  error?: string;
}

export type TransferPlatform = "spotify" | "apple" | "soundcloud" | "ytmusic";

export interface TransferConnectorStatus {
  platform: TransferPlatform;
  connected: boolean;
  accountName?: string;
}

export interface TransferPlaylistSummary {
  id: string;
  title: string;
  trackCount: number;
  artworkUrl: string;
}

export interface TransferLibrarySummary {
  platform: TransferPlatform;
  accountName?: string;
  likedTracksCount: number;
  albumsCount: number;
  artistsCount: number;
  playlists: TransferPlaylistSummary[];
}

export interface TransferSelection {
  includeLikedTracks: boolean;
  includeAlbums: boolean;
  includeArtists: boolean;
  playlistIds: string[];
}

export type MusicControlAction =
  | "play"
  | "pause"
  | "toggle"
  | "next"
  | "previous"
  | "forward10"
  | "rewind10";

export interface MusicElectronApi {
  musicGetState: () => Promise<MusicPlayerState>;
  musicControl: (action: MusicControlAction) => Promise<MusicPlayerState>;
  musicSeek: (timeSec: number) => Promise<MusicPlayerState>;
  musicSetVolume: (volume: number) => Promise<MusicPlayerState>;
  musicSetShuffle: (enabled: boolean) => Promise<MusicPlayerState>;
  musicSetAutoNext: (enabled: boolean) => Promise<MusicPlayerState>;
  musicSetMiniPlayerVisible: (visible: boolean) => Promise<void>;
  musicToggleOverlaySwitcher: (focused?: boolean) => Promise<void>;
  musicPlayTrack: (track: MusicTrack, queue?: MusicTrack[]) => Promise<MusicPlayerState>;
  musicPlayQuery: (query: string) => Promise<MusicPlayerState>;
  musicSearch: (query: string) => Promise<MusicTrack[]>;
  musicGetSection: (section: MusicSectionId) => Promise<{
    tracks: MusicTrack[];
    playlists: MusicPlaylist[];
  }>;
  musicGetLyrics: (track: MusicTrack) => Promise<MusicLyricsResult>;
  musicGetMotionArtwork: (track: MusicTrack) => Promise<string | null>;
  musicOpenGoogleLogin: () => Promise<{ isSignedIn: boolean }>;
  musicSignOut: () => Promise<{ isSignedIn: boolean }>;
  musicGetLocalPlaylists: () => Promise<MusicPlaylist[]>;
  musicDeleteLocalPlaylist: (playlistId: string) => Promise<boolean>;
  musicRenamePlaylist: (
    playlistId: string,
    newTitle: string
  ) => Promise<MusicPlaylist | null>;
  musicGetUserLibrary: () => Promise<MusicUserLibrary>;
  musicSaveTrack: (track: MusicTrack) => Promise<MusicTrack[]>;
  musicRemoveTrack: (trackId: string) => Promise<MusicTrack[]>;
  musicRemoveRecentlyPlayed: (trackId: string) => Promise<MusicTrack[]>;
  musicSaveAlbum: (album: MusicAlbum) => Promise<MusicAlbum[]>;
  musicRemoveAlbum: (albumId: string) => Promise<MusicAlbum[]>;
  musicSaveArtist: (artist: MusicArtist) => Promise<MusicArtist[]>;
  musicRemoveArtist: (artistId: string) => Promise<MusicArtist[]>;
  musicCreatePlaylist: (title: string, initialTracks?: MusicTrack[]) => Promise<MusicPlaylist>;
  musicAddTrackToPlaylist: (playlistId: string, track: MusicTrack) => Promise<MusicPlaylist | null>;
  musicAddTracksToPlaylist: (playlistId: string, tracks: MusicTrack[]) => Promise<MusicPlaylist | null>;
  musicRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<MusicPlaylist | null>;
  musicReorderPlaylist: (playlistId: string, orderedTrackIds: string[]) => Promise<MusicPlaylist | null>;
  musicGetNovidades: (page?: number) => Promise<MusicNovidadesCategory[]>;
  musicGetRecommendedArtists: () => Promise<MusicArtistRecommendations>;
  musicSearchPodcasts: (query: string) => Promise<MusicTrack[]>;
  musicDiscoverPodcasts: (page?: number, query?: string) => Promise<MusicPodcastShelf[]>;
  musicGetSavedPodcasts: () => Promise<MusicPodcastChannel[]>;
  musicSavePodcast: (podcast: MusicPodcastChannel) => Promise<MusicPodcastChannel[]>;
  musicRemovePodcast: (podcastId: string) => Promise<MusicPodcastChannel[]>;
  musicGetPodcastDetails: (
    podcast: MusicPodcastChannel,
    page?: number
  ) => Promise<MusicPodcastDetails>;
  musicGetSavedPodcastsFeed: () => Promise<MusicPodcastEpisode[]>;
  musicGetArtistDetails: (artistName: string, artistId?: string) => Promise<MusicArtistDetails>;
  musicGetAlbumDetails: (
    albumTitle: string,
    artistName: string,
    existingTracks?: MusicTrack[],
    albumId?: string
  ) => Promise<MusicAlbum>;
  musicGetSettings: () => Promise<MusicSettings>;
  musicUpdateSettings: (partial: Partial<MusicSettings>) => Promise<MusicSettings>;
  musicClearCache: () => Promise<boolean>;
  musicGetStreamCacheStats: () => Promise<MusicStreamCacheStats>;
  musicClearStreamCache: () => Promise<{ clearedBytes: number }>;
  musicGetRadios: () => Promise<MusicTrack[]>;
  musicGetRadioShelves: (page?: number) => Promise<MusicRadioShelf[]>;
  musicMigratePlaylistUrl: (url: string) => Promise<MusicMigrationProgress>;
  musicMigratePlaylistFile: (
    fileName: string,
    content: string
  ) => Promise<MusicMigrationProgress>;
  musicSyncLocalPlaylistToYtMusic: (
    playlistId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  musicTransferStatus: (
    platform: TransferPlatform
  ) => Promise<TransferConnectorStatus>;
  musicTransferConnect: (
    platform: TransferPlatform
  ) => Promise<TransferConnectorStatus>;
  musicTransferDisconnect: (platform: TransferPlatform) => Promise<void>;
  musicTransferSummary: (
    platform: TransferPlatform
  ) => Promise<TransferLibrarySummary>;
  musicTransferStart: (
    platform: TransferPlatform,
    selection: TransferSelection
  ) => Promise<MusicMigrationProgress>;
  musicInlineVideoNativeQuality: (action: "open" | "previous" | "next" | "select" | "close") => Promise<boolean>;
  musicInlineVideoTitle: () => Promise<string>;
  musicInlineVideoQualities: () => Promise<string[]>;
  musicSelectInlineVideoQuality: (quality: string) => Promise<boolean>;
  musicOpenInlineVideo: (
    youtubeId: string,
    bounds: MusicInlineVideoBounds,
    options?: MusicInlineVideoOptions
  ) => Promise<boolean>;
  musicResizeInlineVideo: (bounds: MusicInlineVideoBounds) => Promise<boolean>;
  musicCloseInlineVideo: () => Promise<boolean>;
  onMusicStateChanged: (cb: (state: MusicPlayerState) => void) => () => void;
  onMusicMigrationProgress: (
    cb: (progress: MusicMigrationProgress) => void
  ) => () => void;
  onMusicOpenVideoFullscreen: (
    cb: (payload: { id: string; title: string }) => void
  ) => () => void;
}
