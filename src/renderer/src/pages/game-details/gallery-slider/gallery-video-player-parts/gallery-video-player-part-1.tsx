import { SpeakerHigh, SpeakerLow, SpeakerX } from "@phosphor-icons/react";
import type { GalleryMediaItem } from "../gallery-slider";

export const AUTO_QUALITY = -1;

export const DEFAULT_ASPECT_RATIO = 16 / 9;

export const FLASH_DURATION_MS = 650;

export const STORYBOARD_FRAMES = 50;

export const STORYBOARD_FRAME_CENTER = 0.5;

export const STORYBOARD_SEEK_TOLERANCE_SECONDS = 0.01;

export const STORYBOARD_MAX_BUFFER_SECONDS = 2;

export const STORYBOARD_MAX_MAX_BUFFER_SECONDS = 4;

export const DEFAULT_UNMUTE_VOLUME = 0.5;

export const SPEAKER_HIGH_VOLUME = 0.5;

export const RESTORE_SEEK_TOLERANCE_SECONDS = 0.5;

export const BUFFERED_RANGE_LOOKAHEAD_SECONDS = 0.5;

export const STORYBOARD_FRAME_WIDTH = 400;

export const STORYBOARD_SEEK_TIMEOUT_MS = 4000;

export const VOLUME_STORAGE_KEY = "trailerVolume";

export const MUTED_STORAGE_KEY = "trailerMuted";

export const SEEK_STEP_SECONDS = 5;

export const DIRECTION_KEY_ALIASES: Record<string, string> = {
  w: "ArrowUp",
  a: "ArrowLeft",
  s: "ArrowDown",
  d: "ArrowRight",
};

export const resolveMediaKey = (key: string) =>
  DIRECTION_KEY_ALIASES[key.toLowerCase()] ?? key;

export const INLINE_IDLE_TIMEOUT_MS = 2500;

export const VIEWER_IDLE_TIMEOUT_MS = 2500;

export const FULLSCREEN_IDLE_TIMEOUT_MS = 500;

export const GALLERY_PAGE_TOOLTIP_ID = "gallery-page-tooltip";

export const GALLERY_VIEWER_TOOLTIP_ID = "gallery-viewer-tooltip";

export type SeekDirection = "back" | "forward";

export interface SeekIndicatorState {
  amount: number;
  presses: number;
  hiding: boolean;
  canceled: boolean;
}

export type SeekIndicators = Partial<Record<SeekDirection, SeekIndicatorState>>;

export interface VolumeIndicatorState {
  presses: number;
  hiding: boolean;
}

export const SEEK_DIRECTIONS: SeekDirection[] = ["back", "forward"];

export const hideSeekIndicators = (
  indicators: SeekIndicators,
  canceled: boolean
): SeekIndicators => {
  const next: SeekIndicators = {};
  SEEK_DIRECTIONS.forEach((direction) => {
    const indicator = indicators[direction];
    if (!indicator) return;
    next[direction] = indicator.hiding
      ? indicator
      : { ...indicator, hiding: true, canceled };
  });
  return next;
};

export interface GalleryPlaybackState {
  time: number;
  volume: number;
  muted: boolean;
  playing: boolean;
  hasPlayed: boolean;
}

export interface GalleryVideoPlayerHandle {
  getState: () => GalleryPlaybackState | null;
  restore: (state: GalleryPlaybackState) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  seekBy: (seconds: number) => void;
  seekToRatio: (ratio: number) => void;
  changeVolume: (delta: number) => void;
  toggleMute: () => void;
  dismissMenu: () => boolean;
  toggleQualityMenu: () => boolean;
  isQualityMenuOpen: () => boolean;
  moveQualityFocus: (delta: number) => void;
  selectFocusedQuality: () => void;
  getControlsState: () => { hidden: boolean; held: boolean };
}

export interface GalleryVideoPlayerProps {
  item: GalleryMediaItem;
  variant: "inline" | "viewer";
  autoPlay?: boolean;
  loadOnDemand?: boolean;
  isFullscreen?: boolean;
  controlsHidden?: boolean;
  className?: string;
  onToggleFullscreen: () => void;
  onHoldChromeChange?: (hold: boolean) => void;
  interactive?: boolean;
  idleTimeoutMs?: number;
  indicatorTimeoutMs?: number;
}

export interface QualityOption {
  id: number;
  label: string;
}

export interface PendingRestore {
  time: number;
  play: boolean;
}

export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

export const formatTime = (seconds: number) => {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}`
    : `${minutes}:${secs}`;
};

export const hasDuration = (value: number) => Number.isFinite(value) && value > 0;

export const getIdleTimeout = (isInline: boolean, isFullscreen: boolean) => {
  if (isInline) return INLINE_IDLE_TIMEOUT_MS;
  if (isFullscreen) return FULLSCREEN_IDLE_TIMEOUT_MS;
  return VIEWER_IDLE_TIMEOUT_MS;
};

export function VolumeIcon({
  level,
  size,
}: Readonly<{ level: number; size: number }>) {
  if (level === 0) return <SpeakerX size={size} weight="fill" />;
  if (level < SPEAKER_HIGH_VOLUME)
    return <SpeakerLow size={size} weight="fill" />;
  return <SpeakerHigh size={size} weight="fill" />;
}

export const readStoredVolume = () => {
  const stored = localStorage.getItem(VOLUME_STORAGE_KEY);
  const volume = stored === null ? Number.NaN : Number(stored);
  return Number.isFinite(volume) ? clamp(volume) : 1;
};

export const readStoredMuted = () => {
  const stored = localStorage.getItem(MUTED_STORAGE_KEY);
  return stored === "true";
};

export const volumeListeners = new Set<() => void>();

export const storeVolume = (volume: number, muted: boolean) => {
  if (readStoredVolume() === volume && readStoredMuted() === muted) return;
  localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
  localStorage.setItem(MUTED_STORAGE_KEY, String(muted));
  volumeListeners.forEach((listener) => listener());
};

export const preventFocusOnClick = (event: React.MouseEvent) => event.preventDefault();

export interface ChromeStateInput {
  isInline: boolean;
  started: boolean;
  loaded: boolean;
  waiting: boolean;
  paused: boolean;
  ended: boolean;
  hasPlayed: boolean;
  autoplayBlocked: boolean;
  qualityMenuOpen: boolean;
  scrubbing: boolean;
  adjustingVolume: boolean;
  hoveringProgress: boolean;
  inlineHovered: boolean;
  inlineKeyboardActive: boolean;
  inlineIdle: boolean;
  viewerControlsHidden: boolean;
}

export const getChromeState = (input: ChromeStateInput) => {
  const showBigPlay =
    !input.scrubbing &&
    (!input.started ||
      (!input.isInline && input.ended) ||
      (input.paused && !input.hasPlayed && input.autoplayBlocked));

  const holdChrome =
    (input.paused && (input.hasPlayed || !input.isInline)) ||
    input.ended ||
    input.qualityMenuOpen ||
    input.scrubbing ||
    input.adjustingVolume ||
    input.hoveringProgress;

  const inlineInactive =
    (!input.inlineHovered && !input.inlineKeyboardActive) || input.inlineIdle;

  return {
    showBigPlay,
    showSpinner:
      input.started && !showBigPlay && (!input.loaded || input.waiting),
    holdChrome,
    controlsHidden: input.isInline
      ? !holdChrome && inlineInactive
      : input.viewerControlsHidden,
  };
};

export const isIndicatorVisible = (
  indicator: { hiding: boolean } | null | undefined
) => !!indicator && !indicator.hiding;
