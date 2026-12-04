import { useEffect, useState, type ReactNode, type SyntheticEvent } from "react";
import { type GalleryVideoHost } from "@renderer/pages/game-details/gallery-slider/gallery-video-host";
import { SEEK_STEP_SECONDS, type GalleryVideoPlayerHandle } from "@renderer/pages/game-details/gallery-slider/gallery-video-player";
import type { GalleryMediaItem } from "@renderer/pages/game-details/gallery-slider/gallery-slider";
import { NavigationAudioService, NavigationService, type FocusOverrides } from "../../../../../services";

export const MEDIA_VIEWER_IDLE_TIMEOUT_MS = 1000;

export const MEDIA_VIEWER_INDICATOR_TIMEOUT_MS = 800;

export const LAYER_FADE_MS = 280;

export const VOLUME_STEP = 0.05;

export const DEFAULT_ASPECT_RATIO = 16 / 9;

export const navigationAudio = NavigationAudioService.getInstance();

export const navigationService = NavigationService.getInstance();

export const EMPTY_VIDEO_HOSTS = new Map<string, GalleryVideoHost>();

export const getNoVideoHandle = (): GalleryVideoPlayerHandle | undefined => undefined;

export const ignorePresentation = () => {};

export const LAYER_CLEANUP_MARGIN_MS = 40;

export type ViewerDirection = "left" | "right" | "up" | "down";

export const NAVIGATION_STEPS: Partial<Record<ViewerDirection, number>> = {
  left: -1,
  right: 1,
};

export const QUALITY_FOCUS_STEPS: Partial<Record<ViewerDirection, number>> = {
  up: -1,
  down: 1,
};

export const SEEK_SECONDS: Partial<Record<ViewerDirection, number>> = {
  left: -SEEK_STEP_SECONDS,
  right: SEEK_STEP_SECONDS,
};

export const VOLUME_CHANGES: Partial<Record<ViewerDirection, number>> = {
  up: VOLUME_STEP,
  down: -VOLUME_STEP,
};

export const applyVideoDirection = (
  video: GalleryVideoPlayerHandle,
  direction: ViewerDirection
) => {
  const seekSeconds = SEEK_SECONDS[direction];
  if (seekSeconds !== undefined) {
    video.seekBy(seekSeconds);
    return;
  }

  const volumeChange = VOLUME_CHANGES[direction];
  if (volumeChange !== undefined) video.changeVolume(volumeChange);
};

export const withLayerReady = (layers: StageLayer[], key: number) =>
  layers.map((layer) =>
    layer.key === key && !layer.ready ? { ...layer, ready: true } : layer
  );

export const withoutLayersBelow = (layers: StageLayer[], key: number) => {
  const position = layers.findIndex((layer) => layer.key === key);
  return position > 0 ? layers.slice(position) : layers;
};

export const STAGE_FOCUS_ID = "game-media-viewer-stage";

export const STAGE_REGION_ID = "game-media-viewer";

export const SIDEBAR_ROOT_REGION_ID = "game-media-viewer-root";

export const SIDEBAR_PANEL_ID = "game-media-viewer-sidebar";

export const SIDEBAR_MIN_WIDTH = 340;

export const SIDEBAR_MAX_WIDTH = 460;

export const SIDEBAR_VIEWPORT_RATIO = 0.3;

export const SIDEBAR_CONTENT_OFFSET = 48;

export const SIDEBAR_SPRING = {
  type: "spring",
  stiffness: 340,
  damping: 36,
  mass: 0.9,
} as const;

export const SIDEBAR_CONTENT_EASE = [0.22, 1, 0.36, 1] as const;

export const INSTANT_TRANSITION = { duration: 0 };

export const SIDEBAR_CONTENT_TRANSITION = {
  duration: 0.26,
  ease: SIDEBAR_CONTENT_EASE,
};

export const getSidebarTransitions = (prefersReducedMotion: boolean | null) =>
  prefersReducedMotion
    ? { panel: INSTANT_TRANSITION, content: INSTANT_TRANSITION }
    : { panel: SIDEBAR_SPRING, content: SIDEBAR_CONTENT_TRANSITION };

export const getPortalTarget = () =>
  document.getElementById("big-picture") ??
  document.getElementById("root") ??
  document.body;

export const getSidebarWidth = () =>
  Math.round(
    Math.min(
      SIDEBAR_MAX_WIDTH,
      Math.max(SIDEBAR_MIN_WIDTH, window.innerWidth * SIDEBAR_VIEWPORT_RATIO)
    )
  );

export function useSidebarWidth() {
  const [width, setWidth] = useState(getSidebarWidth);

  useEffect(() => {
    const update = () => setWidth(getSidebarWidth());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return width;
}

export const isTypingInField = () => {
  const activeElement = globalThis.document.activeElement;

  return (
    activeElement instanceof HTMLInputElement ||
    activeElement instanceof HTMLTextAreaElement ||
    (activeElement instanceof HTMLElement && activeElement.isContentEditable)
  );
};

export const SIDEBAR_STEP_KEYS: Partial<Record<string, number>> = {
  PageUp: -1,
  PageDown: 1,
};

export const isModifiedOrRepeatedKey = (event: KeyboardEvent) =>
  event.ctrlKey || event.metaKey || event.altKey || event.repeat;

export const getKeyboardStep = (event: KeyboardEvent, hasSidebar: boolean) => {
  if (hasSidebar) return SIDEBAR_STEP_KEYS[event.key] ?? 0;

  const key = event.key.toLowerCase();
  if (event.key === "ArrowLeft" || key === "a") return -1;
  if (event.key === "ArrowRight" || key === "d") return 1;
  return 0;
};

export interface MediaViewerImageRenderProps {
  item: GalleryMediaItem;
  className: string;
  onLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
  onPreviewReady: (aspectRatio: number) => void;
  onError: () => void;
}

export interface MediaViewerPresentation {
  chromeHidden: boolean;
  activeVideoId: string | null;
  borrowedVideoIds: string[];
}

export interface MediaViewerProps {
  items: GalleryMediaItem[];
  index: number;
  autoplay?: boolean;
  videoHosts?: Map<string, GalleryVideoHost>;
  videoHoldsChrome?: boolean;
  getVideoHandle?: (id: string) => GalleryVideoPlayerHandle | undefined;
  onPresentationChange?: (presentation: MediaViewerPresentation) => void;
  onNavigate: (index: number) => void;
  onClose: (index: number) => void;
  sidebar?: ReactNode;
  className?: string;
  showFilmstrip?: boolean;
  showCounter?: boolean;
  canNavigatePastEnd?: boolean;
  renderImage?: (props: MediaViewerImageRenderProps) => ReactNode;
  onStagePrimary?: () => void;
  onNavigatePastEnd?: () => void;
  stageNavigationOverrides?: FocusOverrides;
}

export const MEDIA_VIEWER_STAGE_FOCUS_ID = STAGE_FOCUS_ID;

export interface StageLayer {
  key: number;
  itemId: string | undefined;
  ready: boolean;
}

export interface MediaViewerImageProps {
  item: GalleryMediaItem;
  onReady: () => void;
  renderImage?: (props: MediaViewerImageRenderProps) => ReactNode;
}

export function MediaViewerImage({
  item,
  onReady,
  renderImage,
}: Readonly<MediaViewerImageProps>) {
  const [aspectRatio, setAspectRatio] = useState(DEFAULT_ASPECT_RATIO);

  const handleLoaded = (ratio: number) => {
    setAspectRatio(ratio);
    onReady();
  };

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    handleLoaded(
      naturalWidth && naturalHeight
        ? naturalWidth / naturalHeight
        : DEFAULT_ASPECT_RATIO
    );
  };
  const handleError = () => handleLoaded(DEFAULT_ASPECT_RATIO);

  return (
    <div
      className="media-viewer__frame media-viewer__frame--image"
      style={{ "--media-aspect": aspectRatio } as React.CSSProperties}
    >
      {renderImage ? (
        renderImage({
          item,
          className: "media-viewer__image",
          onLoad: handleLoad,
          onPreviewReady: handleLoaded,
          onError: handleError,
        })
      ) : (
        <img
          src={item.src}
          alt={item.alt}
          draggable={false}
          className="media-viewer__image"
          onLoad={handleLoad}
          onError={handleError}
        />
      )}
    </div>
  );
}
