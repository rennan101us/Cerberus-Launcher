import type { ShopAssets } from "@types";
import useEmblaCarousel from "embla-carousel-react";
import type { ReactNode } from "react";
import type { FocusOverrides } from "../../../../services";
import { getOptionalItemFocusTarget } from "../../../../helpers";

export const FADE_TRANSITION_MS = 120;

export const PARTIAL_VISIBLE_SLIDE_RATIO = 0.5;

export const SLIDE_MEASUREMENT_EPSILON_PX = 1;

export const LEFT_INPUT_HELD_THRESHOLD = -0.5;

export const CLICK_DRAG_THRESHOLD_PX = 8;

export type FadeSide = "left" | "right";

export type FocusCarouselCardMode = "store" | "library";

export type EmblaApi = ReturnType<typeof useEmblaCarousel>[1];

export type ResolvedEmblaApi = NonNullable<EmblaApi>;

export interface FocusCarouselGame extends ShopAssets {
  platform?: string | null;
  customIconUrl?: string | null;
  customHeroImageUrl?: string | null;
  customLogoImageUrl?: string | null;
  playTimeInMilliseconds?: number | null;
  achievementCount?: number | null;
  unlockedAchievementCount?: number | null;
}

export interface FocusCarouselProps {
  title?: string;
  headerMeta?: ReactNode;
  games: FocusCarouselGame[];
  regionId?: string;
  showRightFade?: boolean;
  cardMode?: FocusCarouselCardMode;
  cardVariant?: "vertical" | "horizontal";
  getItemId?: (game: FocusCarouselGame) => string;
  onItemActivate?: (game: FocusCarouselGame) => void;
  getItemNavigationOverrides?: (
    game: FocusCarouselGame,
    index: number,
    games: FocusCarouselGame[]
  ) => FocusOverrides | undefined;
  onCarouselItemOpenContextMenu?: (
    game: FocusCarouselGame,
    position: { x: number; y: number },
    restoreFocusId: string
  ) => void;
}

export interface FocusCarouselSlideProps {
  game: FocusCarouselGame;
  index: number;
  itemId: string;
  cardMode: FocusCarouselCardMode;
  cardVariant: "vertical" | "horizontal";
  navigationOverrides?: FocusOverrides;
  onFocused: () => void;
  onActivate?: (game: FocusCarouselGame) => void;
  onCardClick?: (game: FocusCarouselGame) => void;
  onCarouselItemOpenContextMenu?: (
    game: FocusCarouselGame,
    position: { x: number; y: number },
    restoreFocusId: string
  ) => void;
}

export function getDefaultItemNavigationOverrides(
  index: number,
  games: FocusCarouselGame[],
  getItemId?: (game: FocusCarouselGame) => string
): FocusOverrides {
  const previousGame = games[index - 1];
  const nextGame = games[index + 1];

  const leftTarget = previousGame ? getItemId?.(previousGame) : undefined;
  const rightTarget = nextGame ? getItemId?.(nextGame) : undefined;

  return {
    left: getOptionalItemFocusTarget(leftTarget),
    right: getOptionalItemFocusTarget(rightTarget),
  };
}

export function mergeNavigationOverrides(
  base: FocusOverrides,
  custom?: FocusOverrides
): FocusOverrides | undefined {
  const merged: FocusOverrides = {
    ...base,
    ...custom,
  };

  return Object.values(merged).some(Boolean) ? merged : undefined;
}

export function getSlideStep(slideRects: DOMRect[]) {
  if (slideRects.length <= 1) return slideRects[0]?.width ?? 0;

  const step = slideRects[1].left - slideRects[0].left;

  if (step <= SLIDE_MEASUREMENT_EPSILON_PX) {
    return slideRects[0]?.width ?? 0;
  }

  return step;
}

export function getVisibleCapacity(
  viewportWidth: number,
  slideWidth: number,
  slideStep: number
) {
  if (viewportWidth <= 0 || slideWidth <= 0 || slideStep <= 0) {
    return 0;
  }

  const fullVisibleCount =
    viewportWidth + SLIDE_MEASUREMENT_EPSILON_PX >= slideWidth
      ? Math.floor(
          (viewportWidth - slideWidth + SLIDE_MEASUREMENT_EPSILON_PX) /
            slideStep
        ) + 1
      : 0;

  const remainingWidth = viewportWidth - fullVisibleCount * slideStep;
  const hasHalfVisibleTrailingSlide =
    remainingWidth + SLIDE_MEASUREMENT_EPSILON_PX >=
    slideWidth * PARTIAL_VISIBLE_SLIDE_RATIO;

  return Math.max(1, fullVisibleCount + (hasHalfVisibleTrailingSlide ? 1 : 0));
}

export function getViewportSlideMetrics(emblaApi: ResolvedEmblaApi): {
  firstVisibleIndex: number;
  visibleCount: number;
  visibleIndexes: number[];
} | null {
  const slideNodes = emblaApi.slideNodes();
  if (slideNodes.length === 0) return null;

  // Use Embla's cached engine measurements to avoid forcing synchronous layout
  // (getBoundingClientRect on every slide) on every 60-120fps navigation tick.
  const engine = emblaApi.internalEngine();
  const containerWidth = engine.containerRect.width;
  const slideSizes = engine.slideRects;

  if (containerWidth > 0 && slideSizes.length === slideNodes.length) {
    const scrollOffset = -engine.location.get();
    const slideWidth = slideSizes[0]?.width ?? 0;
    const slideStep =
      slideSizes.length > 1
        ? Math.max(1, slideSizes[1]!.left - slideSizes[0]!.left)
        : Math.max(1, slideWidth);

    if (slideWidth > 0 && slideStep > 0) {
      const visibleIndexes: number[] = [];
      for (let index = 0; index < slideSizes.length; index += 1) {
        const rect = slideSizes[index]!;
        const slideLeft = rect.left - scrollOffset;
        const slideRight = slideLeft + rect.width;
        const visibleWidth = Math.max(
          0,
          Math.min(slideRight, containerWidth) - Math.max(slideLeft, 0)
        );
        if (
          visibleWidth + SLIDE_MEASUREMENT_EPSILON_PX >=
          rect.width * PARTIAL_VISIBLE_SLIDE_RATIO
        ) {
          visibleIndexes.push(index);
        }
      }

      if (visibleIndexes.length > 0) {
        const firstVisibleIndex = visibleIndexes[0]!;
        const visibleCount = Math.max(
          1,
          Math.min(
            getVisibleCapacity(containerWidth, slideWidth, slideStep),
            slideSizes.length - firstVisibleIndex
          )
        );
        return { firstVisibleIndex, visibleCount, visibleIndexes };
      }
    }
  }

  const viewportRect = emblaApi.rootNode().getBoundingClientRect();
  const slideRects = slideNodes.map((slideNode) =>
    slideNode.getBoundingClientRect()
  );

  if (slideRects.length === 0) return null;

  const slideWidth = slideRects[0]?.width ?? 0;
  const slideStep = getSlideStep(slideRects);

  if (slideWidth <= 0 || slideStep <= 0) return null;

  const visibleIndexes = slideRects.reduce<number[]>(
    (indexes, slideRect, index) => {
      const visibleWidth = Math.max(
        0,
        Math.min(slideRect.right, viewportRect.right) -
          Math.max(slideRect.left, viewportRect.left)
      );

      if (
        visibleWidth + SLIDE_MEASUREMENT_EPSILON_PX >=
        slideRect.width * PARTIAL_VISIBLE_SLIDE_RATIO
      ) {
        indexes.push(index);
      }

      return indexes;
    },
    []
  );

  if (visibleIndexes.length === 0) return null;

  const firstVisibleIndex = visibleIndexes[0];
  const visibleCount = Math.max(
    1,
    Math.min(
      getVisibleCapacity(viewportRect.width, slideWidth, slideStep),
      slideRects.length - firstVisibleIndex
    )
  );

  return {
    firstVisibleIndex,
    visibleCount,
    visibleIndexes,
  };
}
