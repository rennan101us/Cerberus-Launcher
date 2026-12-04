import type { MusicPlayerState } from "../../../../types/ipc/music.ipc.types";

export const INITIAL_MUSIC_PLAYER_STATE: MusicPlayerState = {
  ready: false,
  isSignedIn: false,
  isPlaying: false,
  shuffle: false,
  autoNext: true,
  currentTimeSec: 0,
  durationSec: 0,
  volume: 75,
  isMuted: false,
  track: null,
  queue: [],
};
