/**
 * Assinatura TypeScript compacta (~700 tokens) injetada no prompt da Cerberus
 * para o padrão Cloudflare Code Mode local.
 */
export const CERBERUS_SANDBOX_DTS = `
// Cerberus.app Sandbox API (Code Mode — execute múltiplas ações em 1 bloco \`\`\`cerberus-code\`\`\`)
declare const cerberus: {
  catalogue: {
    search(query: string, tab?: "pc" | "macos" | "switch1" | "switch2" | "classics" | "tools" | "all"): Promise<{ summary: string; cards: unknown[] }>;
  };
  library: {
    list(): Promise<{ summary: string; installed: string[]; downloading: string[] }>;
    toggleFavorite(gameTitle: string, favorite?: boolean): Promise<{ ok: boolean; message: string }>;
    launch(gameTitle: string): Promise<{ ok: boolean; message: string }>;
    close(gameTitle: string): Promise<{ ok: boolean; message: string }>;
    uninstall(gameTitle: string, options?: { mode?: "trash" | "permanent"; deleteSaves?: boolean; removeFromLibrary?: boolean; confirmed?: boolean }): Promise<{ ok: boolean; message: string }>; // DESTRUTIVO: perguntar Lixeira vs Permanente; preserva saves por padrão
  };
  gameFix: {
    listConfigFiles(gameTitle: string, query?: string): Promise<{ ok: boolean; files: string[]; message: string }>;
    readConfigFile(gameTitle: string, filePath: string): Promise<{ ok: boolean; content: string; message: string }>;
    editConfigFile(gameTitle: string, filePath: string, patch: { search?: string; replace?: string; iniSection?: string; iniKey?: string; iniValue?: string; fullContent?: string }, confirmed?: boolean): Promise<{ ok: boolean; backupPath?: string; message: string }>;
    restoreBackup(gameTitle: string, backupPath: string): Promise<{ ok: boolean; message: string }>;
    setDllOverrides(gameTitle: string, overrides: Record<string, string> | string, options?: { scope?: "game" | "bottle"; confirmed?: boolean }): Promise<{ ok: boolean; wineDllOverrides?: string; message: string }>;
    setLaunchOptionsAndEnv(gameTitle: string, patch: { launchOptions?: string | null; appendLaunchOptions?: string; envVars?: Record<string, string | null>; macOSCompatibility?: Record<string, unknown> }, confirmed?: boolean): Promise<{ ok: boolean; message: string }>;
  };
  storage: {
    getDiskInfo(targetPath?: string): Promise<{ ok: boolean; disks: Array<{ label: string; path: string; freeBytes: number; totalBytes: number; usedPercent: number; summary: string }>; summary: string }>;
    findLeftoverInstallers(gameTitleFilter?: string): Promise<{ ok: boolean; items: Array<{ gameTitle: string; path: string; sizeFormatted: string; kind: string }>; totalReclaimableFormatted: string; message: string }>;
    deleteInstallers(targetPaths: string[], options?: { mode?: "trash" | "permanent"; confirmed?: boolean }): Promise<{ ok: boolean; freedFormatted: string; message: string }>; // DESTRUTIVO: perguntar Lixeira vs Permanente
    uninstallGame(gameTitle: string, options?: { mode?: "trash" | "permanent"; deleteSaves?: boolean; removeFromLibrary?: boolean; confirmed?: boolean }): Promise<{ ok: boolean; message: string }>; // DESTRUTIVO: perguntar Lixeira vs Permanente; preserva saves por padrão
  };
  music: {
    getState(): Promise<{ isPlaying: boolean; streamStatus: string; track: { id: string; title: string; artist: string } | null; currentTimeSec: number; durationSec: number; volume: number; shuffle: boolean; autoNext: boolean; queueCount: number }>;
    control(action: "play" | "pause" | "toggle" | "next" | "prev" | "stop"): Promise<{ ok: boolean; isPlaying: boolean; track: string | null }>;
    playQuery(query: string): Promise<{ ok: boolean; playing?: { id: string; title: string; artist: string }; message: string }>;
    playTrack(track: Record<string, unknown>, queue?: Array<Record<string, unknown>>): Promise<{ ok: boolean }>;
    seek(timeSec: number): Promise<{ ok: boolean }>;
    setVolume(volume: number): Promise<{ ok: boolean; volume: number }>;
    setShuffle(enabled: boolean): Promise<{ ok: boolean; shuffle: boolean }>;
    setAutoNext(enabled: boolean): Promise<{ ok: boolean; autoNext: boolean }>;
    setMiniPlayerVisible(visible: boolean): Promise<{ ok: boolean }>;
    getLyrics(track?: Record<string, unknown>): Promise<{ ok: boolean; plainLyrics?: string }>;
    getLibrary(): Promise<{ tracksCount: number; albumsCount: number; artistsCount: number; playlistsCount: number; podcastsCount: number; tracks: unknown[]; albums: unknown[]; artists: unknown[]; playlists: unknown[]; podcasts: unknown[] }>;
    searchTracks(query: string, limit?: number): Promise<unknown[]>;
    saveTrack(track: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
    removeTrack(trackId: string): Promise<{ ok: boolean; message: string }>;
    saveAlbum(album: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
    removeAlbum(albumId: string): Promise<{ ok: boolean; message: string }>;
    saveArtist(artist: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
    removeArtist(artistId: string): Promise<{ ok: boolean; message: string }>;
    createPlaylist(title: string, initialTracks?: unknown[]): Promise<{ ok: boolean; playlist: unknown }>;
    deletePlaylist(playlistId: string): Promise<{ ok: boolean; message: string }>;
    addTrackToPlaylist(playlistId: string, track: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
    removeTrackFromPlaylist(playlistId: string, trackId: string): Promise<{ ok: boolean; message: string }>;
    getArtistDetails(artistName: string, artistId?: string): Promise<unknown>;
    getAlbumDetails(albumTitle: string, artistName: string, albumId?: string): Promise<unknown>;
    getRecommendedArtists(): Promise<unknown>;
    getNovidades(page?: number): Promise<unknown[]>;
    getRadios(page?: number): Promise<unknown[]>;
    searchPodcasts(query: string): Promise<unknown[]>;
    discoverPodcasts(page?: number, query?: string): Promise<unknown>;
    getSavedPodcastsFeed(): Promise<unknown>;
    savePodcast(podcast: Record<string, unknown>): Promise<{ ok: boolean; message: string }>;
    removePodcast(podcastId: string): Promise<{ ok: boolean; message: string }>;
    getSettings(): Promise<Record<string, unknown>>;
    updateSettings(partial: Record<string, unknown>): Promise<Record<string, unknown>>;
    openScreen(options?: { tab?: "library" | "radios" | "podcasts" | "novidades"; filter?: "continue" | "playlists" | "artists" | "albums" | "tracks" }): Promise<{ ok: boolean; message: string }>;
  };
  downloads: {
    findSources(gameTitle: string): Promise<{ count: number; sources: Array<{ id: string; title: string; source: string; size?: string }> }>;
    start(sourceIdOrTitle: string): Promise<{ ok: boolean; message: string }>;
  };
  ports: {
    start(gameTitle: string, target: "macos" | "ios" | "android"): Promise<{ ok: boolean; message: string }>;
  };
  repair: {
    diagnoseAndFix(gameTitle: string): Promise<{ ok: boolean; checks: string[]; actionsApplied: string[]; message: string }>;
  };
  diagnostics: {
    readGameLogs(gameTitle?: string, maxLines?: number): Promise<{ ok: boolean; logSnippet: string }>;
  };
  guides: {
    youtubePiP(gameTitle: string, query: string, autoOpen?: boolean): Promise<{ ok: boolean; videoId?: string; cards: unknown[] }>;
    walkthrough(gameTitle: string, query: string): Promise<{ text: string; cards: unknown[] }>;
  };
  browser: {
    openInBigPicture(url: string, title?: string): Promise<{ ok: boolean; message: string }>;
    searchInBigPicture(query: string): Promise<{ ok: boolean; url: string; message: string }>;
    readPage(url: string): Promise<{ title: string; text: string }>;
  };
  settings: {
    getPreferences(): Promise<Record<string, unknown>>;
    setHighlightTheme(themeOrHex: string, customHex?: string): Promise<{ ok: boolean; message: string }>;
    toggleSetting(key: string, value?: boolean): Promise<{ ok: boolean; message: string }>;
  };
  gaming: {
    getActiveGame(): Promise<{ title: string | null }>;
    getAchievements(gameTitle?: string): Promise<{ summary: string; items: Array<{ name: string; unlocked: boolean }> }>;
    captureScreen(gameTitle?: string): Promise<{ ok: boolean; hasImage: boolean }>;
    notify(title: string, description?: string, variant?: "success" | "info" | "warning" | "error"): Promise<{ ok: boolean }>;
  };
  memory: {
    saveFact(fact: string, category?: "about_player" | "relationship" | "shared_gaming"): Promise<{ ok: boolean }>;
    search(query: string): Promise<string[]>;
  };
  mcp: Record<string, Record<string, (args?: Record<string, unknown>) => Promise<unknown>>>;
};
`.trim();
