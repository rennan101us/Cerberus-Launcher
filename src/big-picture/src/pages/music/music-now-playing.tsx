import { useEffect, useMemo, useRef, useState } from "react";
import {
  DiscIcon,
  PictureInPictureIcon,
  VideoCameraIcon,
} from "@phosphor-icons/react";
import type {
  MusicLyricsResult,
  MusicPlayerState,
} from "../../../../types/ipc/music.ipc.types";
import { FocusItem } from "../../components/common/focus-item";
import { AnimatedCoverArt } from "../../components/music/animated-cover-art";
import { MusicButton } from "./music-button";
import {
  MusicTrackLinks,
  type MusicTrackNavigation,
} from "./music-track-links";

interface MusicNowPlayingProps extends MusicTrackNavigation {
  state: MusicPlayerState;
  lyrics: MusicLyricsResult | null;
  lyricsError?: boolean;
  onVideoLayout: (active: boolean, title?: string) => void;
  onRetryLyrics?: () => void;
  motionArtworkUrl: string | null;
  onSeek: (timeSec: number) => void;
  initialVideoMode?: boolean;
  suspendVideo?: boolean;
  onOpenPip?: (youtubeId: string, title: string) => void;
}

function cleanLyricLine(text: string): string {
  return text.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*/g, "").trim();
}

function getHighResArtwork(url: string, id?: string): string {
  if (!url) return id ? `https://i.ytimg.com/vi/${id}/sddefault.jpg` : "";
  if (url.includes("googleusercontent.com")) {
    return url.replace(/=w\d+-h\d+[^&\s]*/i, "=w1000-h1000-l90-rj");
  }
  if (url.includes("i.ytimg.com") && url.includes("hqdefault.jpg")) {
    return url.replace("hqdefault.jpg", "sddefault.jpg");
  }
  return url;
}

export function extractYoutubeId(id?: string): string | null {
  if (!id) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
  const match = id.match(/(?:v=|youtu\.be\/|embed\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

export function MusicNowPlaying({
  state,
  onOpenArtist,
  onOpenAlbum,
  lyrics,
  lyricsError,
  onVideoLayout,
  motionArtworkUrl,
  onSeek,
  initialVideoMode = false,
  suspendVideo = false,
  onOpenPip,
}: MusicNowPlayingProps) {
  const activeLineRef = useRef<HTMLParagraphElement | null>(null);
  const videoHostRef = useRef<HTMLDivElement | null>(null);
  const currentTimeRef = useRef(state.currentTimeSec);
  currentTimeRef.current = state.currentTimeSec;

  const [videoMode, setVideoMode] = useState(initialVideoMode);

  useEffect(() => {
    setVideoMode(initialVideoMode);
  }, [initialVideoMode, state.track?.id]);

  const youtubeId = extractYoutubeId(state.track?.id);

  const videoOnly = Boolean(videoMode && youtubeId);
  useEffect(() => {
    onVideoLayout(videoOnly);
    if (!videoOnly) return;
    let active = true;
    const timer = window.setInterval(() => {
      void window.electron.musicInlineVideoTitle().then((title) => {
        if (active && title) onVideoLayout(true, title);
      });
    }, 1500);
    return () => {
      active = false;
      window.clearInterval(timer);
      onVideoLayout(false);
    };
  }, [youtubeId, videoOnly, onVideoLayout]);

  // Mount / resize / tear down direct-mode YouTube WebContentsView (same tech as PiP, zero embed errors)
  useEffect(() => {
    if (!videoMode || !youtubeId || suspendVideo) {
      void window.electron.musicCloseInlineVideo?.();
      return;
    }

    let cancelled = false;
    let opened = false;

    const readBounds = () => {
      const el = videoHostRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const quality = document.querySelector<HTMLElement>(".bp-music-video-quality");
      const anchor = quality?.parentElement;
      // The native video sits above the renderer, including the quality popover.
      const bottom = quality && anchor
        ? Math.min(rect.bottom, anchor.getBoundingClientRect().top - 12 - quality.offsetHeight)
        : rect.bottom;
      if (rect.width < 10 || rect.height < 10) return null;
      return {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.max(1, Math.round(bottom - rect.top)),
      };
    };

    const syncBounds = () => {
      if (cancelled) return;
      const bounds = readBounds();
      if (!bounds) return;
      if (!opened) {
        opened = true;
        void window.electron.musicOpenInlineVideo?.(youtubeId, bounds, {
          startSec: Math.max(0, Math.floor(currentTimeRef.current)),
          muted: false,
          headerControls: videoOnly,
          startPlaying: initialVideoMode || state.isPlaying,
        });
      } else {
        void window.electron.musicResizeInlineVideo?.(bounds);
      }
    };

    const raf = window.requestAnimationFrame(syncBounds);
    const el = videoHostRef.current;
    const ro =
      el && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(syncBounds)
        : null;
    if (el && ro) ro.observe(el);
    window.addEventListener("resize", syncBounds);
    window.addEventListener("cerberus:music-video-layout", syncBounds);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", syncBounds);
      window.removeEventListener("cerberus:music-video-layout", syncBounds);
      void window.electron.musicCloseInlineVideo?.();
    };
  }, [videoMode, youtubeId, suspendVideo, videoOnly]);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (state.currentTimeSec >= lyrics.lines[i].timeSec) idx = i;
      else break;
    }
    return idx;
  }, [lyrics, state.currentTimeSec]);

  useEffect(() => {
    activeLineRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [activeLyricIndex]);

  if (!state.track) return null;

  const hdArt = getHighResArtwork(state.track.artworkUrl, state.track.id);

  return (
    <div className={`bp-music-fullscreen ${videoOnly ? "is-video-only" : ""}`}>
      <div
        className="bp-music-fullscreen__backdrop"
        style={{ backgroundImage: `url(${hdArt})` }}
      />

      <div className="bp-music-fullscreen__split">
        <div className="bp-music-fullscreen__left">
          {videoMode && youtubeId ? (
            <div
              ref={videoHostRef}
              className="bp-music-fullscreen__video-wrap"
              aria-label={`Vídeo: ${state.track.title}`}
            />
          ) : (
            <AnimatedCoverArt
              artworkUrl={hdArt}
              motionArtworkUrl={motionArtworkUrl}
              alt={state.track.title}
              className="bp-music-fullscreen__art"
            />
          )}

          <div className="bp-music-fullscreen__meta">
            {!videoOnly && <h3>{state.track.title}</h3>}
            <MusicTrackLinks
              track={state.track}
              onOpenArtist={onOpenArtist}
              onOpenAlbum={onOpenAlbum}
            />
            {youtubeId && (
              <div className="bp-music-fullscreen__media-actions">
                <MusicButton
                  type="button"
                  className={`bp-music-pill is-outline ${videoMode ? "is-saved" : ""}`}
                  onClick={() => setVideoMode((v) => !v)}
                >
                  {videoMode ? <DiscIcon size={16} /> : <VideoCameraIcon size={16} />}
                  <span>{videoMode ? "Ver Capa" : "Ver Vídeo"}</span>
                </MusicButton>
                <MusicButton
                  type="button"
                  className="bp-music-pill is-outline"
                  onClick={() => {
                    void window.electron.musicCloseInlineVideo?.();
                    if (onOpenPip) {
                      onOpenPip(youtubeId, state.track!.title);
                    } else {
                      void window.electron.openPipVideo(youtubeId, state.track!.title);
                    }
                  }}
                >
                  <PictureInPictureIcon size={16} />
                  <span>Abrir no PiP</span>
                </MusicButton>
              </div>
            )}
          </div>
        </div>

        {!videoOnly && <div className="bp-music-fullscreen__lyrics">
          <div className="bp-music-fullscreen__lyrics-scroll">
            {lyrics && lyrics.lines.length > 0 ? (
              lyrics.lines.map((line, i) => {
                const cleaned = cleanLyricLine(line.text);
                if (!cleaned) return null;
                return (
                  <FocusItem key={`${line.timeSec}-${i}`} asChild>
                    <p
                      tabIndex={0}
                      role={lyrics.synced ? "button" : undefined}
                      ref={i === activeLyricIndex ? activeLineRef : undefined}
                      data-distance={
                        activeLyricIndex >= 0
                          ? Math.min(3, Math.abs(i - activeLyricIndex))
                          : 0
                      }
                      className={
                        i === activeLyricIndex
                          ? "is-active"
                          : i < activeLyricIndex
                            ? "is-past"
                            : "is-upcoming"
                      }
                      onClick={() => {
                        if (lyrics.synced && line.timeSec >= 0)
                          onSeek(line.timeSec);
                      }}
                    >
                      {cleaned}
                    </p>
                  </FocusItem>
                );
              })
            ) : (
              <div className="bp-music-fullscreen__lyrics-empty" role="status">
                {lyrics === null && !lyricsError
                  ? "Carregando letra…"
                  : "Letra sincronizada não disponível para esta faixa."}
              </div>
            )}
          </div>
        </div>}
      </div>
    </div>
  );
}
