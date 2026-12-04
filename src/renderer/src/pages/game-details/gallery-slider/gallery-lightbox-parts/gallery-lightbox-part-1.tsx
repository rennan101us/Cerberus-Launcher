import { useState, type ReactNode } from "react";
import cn from "classnames";
import { useTranslation } from "react-i18next";
import { CornersOut } from "@phosphor-icons/react";
import { GALLERY_VIEWER_TOOLTIP_ID, type GalleryPlaybackState, type GalleryVideoPlayerHandle } from "../gallery-video-player";
import { type GalleryVideoHost } from "../gallery-video-host";
import type { GalleryMediaItem } from "../gallery-slider";

export const ESCAPE_AFTER_FULLSCREEN_EXIT_MS = 300;

export const LAYER_FADE_MS = 280;

export const LAYER_CLEANUP_MARGIN_MS = 40;

export const OPEN_FADE_MS = 200;

export const OPEN_FADE_FALLBACK_MARGIN_MS = 60;

export const getPageRoot = () => document.getElementById("root");

export let pageHolds = 0;

export let restorePageSize: (() => void) | null = null;

export const acquirePageHold = () => {
  pageHolds += 1;
  const page = getPageRoot();
  if (pageHolds > 1 || !page) return;

  const { width, height } = page.getBoundingClientRect();
  const previousWidth = page.style.width;
  const previousHeight = page.style.height;
  page.style.width = `${width}px`;
  page.style.height = `${height}px`;

  restorePageSize = () => {
    page.style.width = previousWidth;
    page.style.height = previousHeight;
  };
};

export const releasePageHold = () => {
  if (pageHolds === 0) return;
  pageHolds -= 1;
  if (pageHolds > 0) return;
  restorePageSize?.();
  restorePageSize = null;
};

export let fullscreenQueue: Promise<unknown> = Promise.resolve();

export const queueFullscreen = (operation: () => Promise<void>) => {
  const run = fullscreenQueue.then(operation);
  fullscreenQueue = run.catch(() => {});
  return run;
};

export const enterElementFullscreen = (element: HTMLElement) =>
  queueFullscreen(() =>
    document.fullscreenElement === element
      ? Promise.resolve()
      : element.requestFullscreen({ navigationUI: "hide" })
  );

export const leaveFullscreen = () =>
  queueFullscreen(() =>
    document.fullscreenElement ? document.exitFullscreen() : Promise.resolve()
  ).catch(() => {});

export const VOLUME_STEP = 0.05;

export const DEFAULT_ASPECT_RATIO = 16 / 9;

export interface GalleryViewerPresentation {
  isFullscreen: boolean;
  chromeHidden: boolean;
  activeVideoId: string | null;
  borrowedVideoIds: string[];
}

export interface GalleryImageRenderContext {
  isFullscreen: boolean;
  onReady: () => void;
  onToggleFullscreen: () => void;
}

export interface GalleryLightboxProps {
  visible: boolean;
  items: GalleryMediaItem[];
  index: number;
  fullscreen?: boolean;
  initialChromeHidden?: boolean;
  autoplay?: boolean;
  videoHosts?: Map<string, GalleryVideoHost>;
  videoHoldsChrome?: boolean;
  toggleFullscreenRef?: React.MutableRefObject<(() => void) | null>;
  getVideoHandle?: (id: string) => GalleryVideoPlayerHandle | undefined;
  onPresentationChange?: (presentation: GalleryViewerPresentation) => void;
  renderImage?: (
    item: GalleryMediaItem,
    context: GalleryImageRenderContext
  ) => ReactNode;
  renderSidebar?: (item: GalleryMediaItem, index: number) => ReactNode;
  getCaption?: (
    item: GalleryMediaItem,
    context: { isSidebarOpen: boolean }
  ) => string | null;
  showFilmstrip?: boolean;
  showCounter?: boolean;
  hasMoreAfter?: boolean;
  trapFocus?: boolean;
  onNavigatePastEnd?: () => void;
  onClose: (index: number, playback?: GalleryPlaybackState) => void;
  onNavigate: (index: number) => void;
}

export const NO_VIDEO_HOSTS = new Map<string, GalleryVideoHost>();

export const getNoVideoHandle = (): GalleryVideoPlayerHandle | undefined => undefined;

export const isInsideScrollable = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest("[data-gallery-scrollable], [role='dialog']") !== null;

export interface StageLayer {
  key: number;
  itemId: string | undefined;
  ready: boolean;
}

export interface GalleryImageMediaHandlers {
  onImageLoad: (image: HTMLImageElement) => void;
  onAspectRatioReady: (aspectRatio: number) => void;
  onImageError: () => void;
  onDoubleClick: () => void;
}

export interface GalleryLightboxImageProps extends GalleryImageRenderContext {
  item: GalleryMediaItem;
  imageClassName?: string;
  children?: ReactNode;
  onImageError?: () => void;
  renderMedia?: (handlers: GalleryImageMediaHandlers) => ReactNode;
}

export const preventFocusOnClick = (event: React.MouseEvent) => event.preventDefault();

export const withLayerReady = (layers: StageLayer[], key: number) =>
  layers.map((layer) =>
    layer.key === key && !layer.ready ? { ...layer, ready: true } : layer
  );

export const withoutLayersBelow = (layers: StageLayer[], key: number) => {
  const position = layers.findIndex((layer) => layer.key === key);
  return position > 0 ? layers.slice(position) : layers;
};

export type ShortcutResult = "wake" | "quiet" | null;

export const isActivatingFocusedControl = (
  event: KeyboardEvent,
  root: HTMLElement | null
) => {
  if (event.key !== " " && event.key !== "Enter") return false;
  const target = event.target;
  if (!(target instanceof HTMLElement) || !root) return false;
  if (target === root || !root.contains(target)) return false;
  return target.closest("button") !== null;
};

export function GalleryLightboxImage({
  item,
  isFullscreen,
  imageClassName,
  children,
  onReady,
  onToggleFullscreen,
  onImageError,
  renderMedia,
}: Readonly<GalleryLightboxImageProps>) {
  const { t } = useTranslation("game_details");
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const fullscreenLabel = isFullscreen ? t("exit_fullscreen") : t("fullscreen");

  const handleLoaded = (ratio: number) => {
    setAspectRatio(ratio);
    onReady();
  };

  const handleImageLoad = ({ naturalWidth, naturalHeight }: HTMLImageElement) =>
    handleLoaded(
      naturalWidth && naturalHeight
        ? naturalWidth / naturalHeight
        : DEFAULT_ASPECT_RATIO
    );

  const handleImageError = () => {
    handleLoaded(DEFAULT_ASPECT_RATIO);
    onImageError?.();
  };

  return (
    <div
      className="gallery-lightbox__frame gallery-lightbox__frame--image"
      style={
        {
          "--media-aspect": aspectRatio ?? DEFAULT_ASPECT_RATIO,
        } as React.CSSProperties
      }
    >
      {renderMedia ? (
        renderMedia({
          onImageLoad: handleImageLoad,
          onAspectRatioReady: handleLoaded,
          onImageError: handleImageError,
          onDoubleClick: onToggleFullscreen,
        })
      ) : (
        <img
          src={item.src}
          alt={item.alt}
          draggable={false}
          className={cn("gallery-lightbox__image", imageClassName)}
          onLoad={(event) => handleImageLoad(event.currentTarget)}
          onError={handleImageError}
          onDoubleClick={onToggleFullscreen}
        />
      )}

      {children}

      {!isFullscreen && (
        <button
          type="button"
          className="gallery-lightbox__frame-button gallery-lightbox__chrome"
          onClick={onToggleFullscreen}
          onMouseDown={preventFocusOnClick}
          aria-label={fullscreenLabel}
          data-tooltip-id={GALLERY_VIEWER_TOOLTIP_ID}
          data-tooltip-content={`${fullscreenLabel} (F)`}
          data-tooltip-place="top"
          data-gallery-chrome
        >
          <CornersOut size={26} weight="bold" />
        </button>
      )}
    </div>
  );
}

export const renderDefaultImage = (
  item: GalleryMediaItem,
  context: GalleryImageRenderContext
) => <GalleryLightboxImage item={item} {...context} />;
