import { useRef } from "react";
import { MusicSlider } from "./music-slider";
import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  ChatTextIcon,
  FastForwardIcon,
  PauseIcon,
  PlayIcon,
  QueueIcon,
  RepeatIcon,
  RewindIcon,
  ShuffleIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "@phosphor-icons/react";
import type {
  MusicControlAction,
  MusicPlayerState,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";
import { MusicButton } from "./music-button";
import { MusicVideoQuality } from "./music-video-quality";
import { MusicQueuePopover } from "./music-queue-popover";
import { MusicVolumeControl } from "./music-volume-control";
import type { MusicTrackNavigation } from "./music-track-links";

interface MusicBottomBarProps extends Partial<MusicTrackNavigation> {
  state: MusicPlayerState;
  isFullscreen: boolean;
  volumeFocusId?: string;
  playFocusId?: string;
  videoControls?: boolean;
  videoTitle?: string;
  qualityOpen?: boolean;
  onQualityOpenChange?: (open: boolean) => void;
  isQueueOpen?: boolean;
  onControl: (action: MusicControlAction) => void;
  onSeek: (timeSec: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleShuffle: () => void;
  onToggleAutoNext: () => void;
  onToggleQueue?: () => void;
  onCloseQueue?: () => void;
  onSelectQueueTrack?: (track: MusicTrack, queue: MusicTrack[]) => void;
  onToggleLyrics?: () => void;
  onToggleFullscreen?: () => void;
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export function MusicBottomBar({
  state,
  onOpenArtist,
  isFullscreen,
  volumeFocusId,
  playFocusId,
  videoControls,
  videoTitle,
  qualityOpen,
  onQualityOpenChange,
  isQueueOpen = false,
  onControl,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onToggleAutoNext,
  onToggleQueue,
  onCloseQueue,
  onSelectQueueTrack,
  onToggleLyrics,
  onToggleFullscreen,
}: MusicBottomBarProps) {
  const queueAnchorRef = useRef<HTMLDivElement | null>(null);
  const track = state.track;
  const duration = Math.max(1, Math.floor(state.durationSec));
  const current = Math.min(duration, Math.floor(state.currentTimeSec));

  return (
    <div className="bp-music-bottom-bar">
      <div className="bp-music-bottom-bar__inner">
        <div className="bp-music-bottom-bar__track">
          {track ? (
            <>
              <img src={track.artworkUrl} alt={track.title} />
              <div className="bp-music-bottom-bar__meta">
                <div className="bp-music-bottom-bar__title-row">
                  <strong>
                    {(videoControls && videoTitle) || track.title}
                  </strong>
                  {state.streamBadge && (
                    <span
                      style={{
                        marginLeft: 8,
                        padding: "2px 7px",
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 600,
                        letterSpacing: "0.02em",
                        background: "rgba(255, 255, 255, 0.1)",
                        border: "1px solid rgba(255, 255, 255, 0.18)",
                        color: "rgba(255, 255, 255, 0.88)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {state.streamBadge}
                    </span>
                  )}
                </div>
                {onOpenArtist ? (
                  <MusicButton
                    type="button"
                    className="bp-music-bottom-bar__artist-btn"
                    onClick={() => onOpenArtist(track)}
                    title={`Abrir artista ${track.artist}`}
                  >
                    {track.artist}
                  </MusicButton>
                ) : (
                  <span>{track.artist}</span>
                )}
              </div>
            </>
          ) : (
            <span className="bp-music-bottom-bar__idle">
              Selecione uma música ou peça à Cerberus
            </span>
          )}
        </div>

        <div className="bp-music-bottom-bar__center">
          <div className="bp-music-bottom-bar__controls">
            <MusicButton
              type="button"
              className={state.shuffle ? "is-on" : ""}
              onClick={onToggleShuffle}
              title="Aleatório"
              disabled={!track}
            >
              <ShuffleIcon size={16} />
            </MusicButton>
            <MusicButton
              type="button"
              onClick={() => onControl("previous")}
              title="Anterior"
              disabled={!track}
            >
              <SkipBackIcon size={17} weight="fill" />
            </MusicButton>
            <MusicButton
              type="button"
              onClick={() => onControl("rewind10")}
              title="Voltar 10s"
              disabled={!track}
            >
              <RewindIcon size={16} weight="fill" />
            </MusicButton>
            <MusicButton
              type="button"
              focusId={playFocusId}
              className="is-primary"
              onClick={() => onControl("toggle")}
              title={state.isPlaying ? "Pausar" : "Tocar"}
              disabled={!track}
            >
              {state.isPlaying ? (
                <PauseIcon size={19} weight="fill" />
              ) : (
                <PlayIcon size={19} weight="fill" />
              )}
            </MusicButton>
            <MusicButton
              type="button"
              onClick={() => onControl("forward10")}
              title="Avançar 10s"
              disabled={!track}
            >
              <FastForwardIcon size={16} weight="fill" />
            </MusicButton>
            <MusicButton
              type="button"
              onClick={() => onControl("next")}
              title="Próxima"
              disabled={!track}
            >
              <SkipForwardIcon size={17} weight="fill" />
            </MusicButton>
            <MusicButton
              type="button"
              className={state.autoNext !== false ? "is-on" : ""}
              onClick={onToggleAutoNext}
              title="Reprodução contínua"
              disabled={!track}
            >
              <RepeatIcon size={16} />
            </MusicButton>
          </div>

          <div className="bp-music-bottom-bar__timeline">
            <span className="is-current">{fmt(current)}</span>
            <MusicSlider
              step={5}
              min={0}
              max={duration}
              value={current}
              disabled={!track}
              onChange={onSeek}
              aria-label="Progresso da música"
            />
            <span>{fmt(state.durationSec)}</span>
          </div>
        </div>

        <div className="bp-music-bottom-bar__right">
          {videoControls && onQualityOpenChange && (
            <MusicVideoQuality
              key={track?.id}
              open={Boolean(qualityOpen)}
              onOpenChange={onQualityOpenChange}
            />
          )}
          {onToggleQueue && (
            <div ref={queueAnchorRef} className="bp-music-bottom-bar__queue-anchor">
              <MusicQueuePopover
                open={Boolean(isQueueOpen)}
                anchorRef={queueAnchorRef}
                currentTrack={state.track}
                queue={state.queue}
                onClose={() => onCloseQueue?.()}
                onSelectTrack={(selectedTrack, selectedQueue) => {
                  onSelectQueueTrack?.(selectedTrack, selectedQueue);
                }}
              />
              <MusicButton
                focusId="music-bottom-bar-queue-btn"
                type="button"
                className={isQueueOpen ? "is-on" : ""}
                onClick={onToggleQueue}
                disabled={!track && state.queue.length === 0}
                title="Fila de reprodução"
              >
                <QueueIcon size={17} />
              </MusicButton>
            </div>
          )}
          {(onToggleLyrics ?? onToggleFullscreen) && (
            <MusicButton
              type="button"
              className={isFullscreen ? "is-on" : ""}
              onClick={() => {
                if (track) (onToggleLyrics ?? onToggleFullscreen)?.();
              }}
              disabled={!track}
              focusId="music-player-lyrics"
              aria-label="Letras sincronizadas"
              title="Letras sincronizadas"
            >
              <ChatTextIcon size={17} />
            </MusicButton>
          )}
          <MusicVolumeControl
            focusId={volumeFocusId}
            value={state.volume}
            onChange={onVolumeChange}
          />
          {onToggleFullscreen && (
            <MusicButton
              type="button"
              className={isFullscreen ? "is-on" : ""}
              onClick={() => {
                if (track) onToggleFullscreen();
              }}
              disabled={!track}
              title={isFullscreen ? "Recolher" : "Tela cheia"}
            >
              {isFullscreen ? (
                <ArrowsInSimpleIcon size={17} />
              ) : (
                <ArrowsOutSimpleIcon size={17} />
              )}
            </MusicButton>
          )}
        </div>
      </div>
    </div>
  );
}
