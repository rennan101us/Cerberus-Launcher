import type { MusicPlayerState } from "../../../../types/ipc/music.ipc.types";
import { SoundwaveWindowService } from "./soundwave-window-service";

/**
 * Announces track changes / playback status to the floating Soundwave overlay
 * so players see the active song over fullscreen games without losing focus.
 */
export async function notifySoundwaveMusicTrack(
  state: MusicPlayerState
): Promise<void> {
  if (!state.track || !state.isPlaying) return;
  try {
    await SoundwaveWindowService.updateState({
      mode: "idle",
      announcement: {
        id: `music-${state.track.id}`,
        title: state.track.title,
        body: `${state.track.artist} • Vol ${state.volume}%`,
        durationMs: 3500,
      },
    } as unknown as Parameters<typeof SoundwaveWindowService.updateState>[0]);
  } catch {
    // Non-fatal if Soundwave is hidden or not initialized
  }
}
