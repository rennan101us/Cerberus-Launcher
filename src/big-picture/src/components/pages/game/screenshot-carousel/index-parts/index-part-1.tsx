import { PlayIcon } from "@phosphor-icons/react";
import { GalleryVideoHost, GalleryVideoSlot } from "@renderer/pages/game-details/gallery-slider/gallery-video-host";
import type { GalleryMediaItem } from "@renderer/pages/game-details/gallery-slider/gallery-slider";
import type { SteamMovie, SteamScreenshot } from "@types";
import type { FocusOverrideTarget } from "../../../../../services";
import { useEffect, useRef } from "react";
import { FocusItem } from "../../../../common";
import { useNavigationIsFocused } from "../../../../../stores";
import { GAME_HERO_ACTIONS_REGION_ID } from "../../navigation";

export const PLAY_ICON_SIZE = 28;

export interface ScreenshotCarouselProps {
  screenshots: SteamScreenshot[];
  videos: SteamMovie[];
  onActiveItemChange?: (itemId: string | null) => void;
  nextContentEntryTarget?: FocusOverrideTarget;
  sidebarEntryTarget?: FocusOverrideTarget;
}

export type MediaItem = GalleryMediaItem & {
  focusId: string;
};

export interface ScreenshotCarouselSlideProps {
  item: MediaItem;
  index: number;
  autoplayEnabled: boolean;
  preferencesLoaded: boolean;
  videoHost?: GalleryVideoHost;
  onFocused: (index: number) => void;
  onSelectItem: (index: number) => void;
  leftNavigationTarget?: FocusOverrideTarget;
  downNavigationTarget?: FocusOverrideTarget;
  rightNavigationTarget?: FocusOverrideTarget;
}

export function ScreenshotCarouselSlide({
  item,
  index,
  autoplayEnabled,
  preferencesLoaded,
  videoHost,
  onFocused,
  onSelectItem,
  leftNavigationTarget,
  downNavigationTarget,
  rightNavigationTarget,
}: Readonly<ScreenshotCarouselSlideProps>) {
  const isFocused = useNavigationIsFocused(item.focusId);
  const surfaceRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return undefined;

    const onClick = () => onSelectItem(index);
    surface.addEventListener("click", onClick);

    return () => surface.removeEventListener("click", onClick);
  }, [index, onSelectItem]);

  useEffect(() => {
    if (!isFocused) return;
    onFocused(index);
  }, [index, isFocused, onFocused]);

  return (
    <article className="game-page__media-carousel-slide">
      <FocusItem
        id={item.focusId}
        navigationOverrides={{
          left: leftNavigationTarget,
          right: rightNavigationTarget,
          up: {
            type: "region",
            regionId: GAME_HERO_ACTIONS_REGION_ID,
            preferRememberedFocus: true,
          },
          down: downNavigationTarget ?? { type: "block" },
        }}
        asChild
      >
        <button
          ref={surfaceRef}
          type="button"
          className="game-page__media-carousel-surface"
          aria-label={`Media item ${index + 1}`}
        >
          {item.type === "video" ? (
            <>
              {videoHost && <GalleryVideoSlot host={videoHost} mode="home" />}

              {preferencesLoaded && !autoplayEnabled && (
                <div className="game-page__media-carousel-play-overlay">
                  <div className="game-page__media-carousel-play-icon">
                    <PlayIcon size={PLAY_ICON_SIZE} weight="fill" />
                  </div>
                </div>
              )}
            </>
          ) : (
            <img
              src={item.src}
              alt={item.alt}
              loading="lazy"
              className="game-page__media-carousel-image"
            />
          )}
        </button>
      </FocusItem>
    </article>
  );
}
