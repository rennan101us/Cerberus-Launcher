import type {
  MusicControlAction,
  MusicLyricsResult,
  MusicMigrationProgress,
  MusicPlayerState,
} from "../../../../types/ipc/music.ipc.types";
import { fetchTrackLyrics } from "../../music/lyrics-service";
import { migratePlaylistFromUrl } from "../../music/migrator/playlist-migrator";
import { ytMusicEngine } from "../../music/ytmusic-engine";

export class CerberusMusicAgentTools {
  public static async playQuery(query: string): Promise<{
    ok: boolean;
    state: MusicPlayerState;
    message: string;
  }> {
    const results = await ytMusicEngine.searchTracks(query, 8);
    if (results.length === 0) {
      return {
        ok: false,
        state: ytMusicEngine.getState(),
        message: `Não encontrei nenhuma música para "${query}".`,
      };
    }
    const state = await ytMusicEngine.playTrack(results[0], results);
    return {
      ok: true,
      state,
      message: `Tocando agora: ${results[0].title} — ${results[0].artist}.`,
    };
  }

  public static async control(
    action: MusicControlAction
  ): Promise<MusicPlayerState> {
    return ytMusicEngine.control(action);
  }

  public static async setVolume(volume: number): Promise<MusicPlayerState> {
    return ytMusicEngine.setVolume(volume);
  }

  public static async getCurrentLyrics(): Promise<MusicLyricsResult | null> {
    const track = ytMusicEngine.getState().track;
    if (!track) return null;
    return fetchTrackLyrics(track, () => ytMusicEngine.getNativeLyricsFallback());
  }

  public static async migrateUrl(url: string): Promise<MusicMigrationProgress> {
    return migratePlaylistFromUrl(url);
  }
}
