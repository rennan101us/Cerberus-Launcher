import { useEffect, useState } from "react";
import {
  PauseIcon,
  PlayIcon,
  SkipBackIcon,
  SkipForwardIcon,
  SpeakerHighIcon,
} from "@phosphor-icons/react";
import type { MusicPlayerState } from "../../../../types/ipc/music.ipc.types";
import { AnimatedCoverArt } from "./animated-cover-art";

export function ChatMusicCard() {
  const [state, setState] = useState<MusicPlayerState | null>(null);
  const [motionUrl, setMotionUrl] = useState<string | null>(null);

  useEffect(() => {
    void window.electron.musicGetState().then(setState).catch(() => {});
    return window.electron.onMusicStateChanged(setState);
  }, []);

  useEffect(() => {
    const track = state?.track;
    if (!track) {
      setMotionUrl(null);
      return;
    }
    void window.electron
      .musicGetMotionArtwork(track)
      .then(setMotionUrl)
      .catch(() => setMotionUrl(null));
  }, [state?.track?.id]);

  if (!state?.track) return null;

  return (
    <div className="bp-chat-music-card" role="region" aria-label="Mini-Player Cerberus Music">
      <AnimatedCoverArt
        artworkUrl={state.track.artworkUrl}
        motionArtworkUrl={motionUrl}
        alt={state.track.title}
        className="bp-chat-music-card__art"
      />
      <div className="bp-chat-music-card__meta">
        <strong>{state.track.title}</strong>
        <span>{state.track.artist}</span>
      </div>
      <div className="bp-chat-music-card__controls">
        <button
          type="button"
          onClick={() => void window.electron.musicControl("previous")}
          aria-label="Faixa anterior"
        >
          <SkipBackIcon size={16} weight="fill" />
        </button>
        <button
          type="button"
          onClick={() => void window.electron.musicControl("toggle")}
          aria-label={state.isPlaying ? "Pausar" : "Tocar"}
        >
          {state.isPlaying ? (
            <PauseIcon size={18} weight="fill" />
          ) : (
            <PlayIcon size={18} weight="fill" />
          )}
        </button>
        <button
          type="button"
          onClick={() => void window.electron.musicControl("next")}
          aria-label="Próxima faixa"
        >
          <SkipForwardIcon size={16} weight="fill" />
        </button>
      </div>
      <div className="bp-chat-music-card__vol">
        <SpeakerHighIcon size={14} />
        <input
          type="range"
          min={0}
          max={100}
          value={state.volume}
          onChange={(e) =>
            void window.electron.musicSetVolume(Number(e.target.value))
          }
          aria-label="Volume independente"
        />
      </div>
    </div>
  );
}
