import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import useEmblaCarousel from "embla-carousel-react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useNavigationStore } from "../../../../stores";
import { HorizontalFocusGroup } from "../../horizontal-focus-group";
import "../styles.scss";
import { useThresholdFocusScroll, useLeftExitLock } from "./index-part-2";
import { useCarouselFade, useCarouselControls, renderStaticSlide } from "./index-part-3";
import { getViewportSlideMetrics, CLICK_DRAG_THRESHOLD_PX, mergeNavigationOverrides, getDefaultItemNavigationOverrides } from "./index-part-1";
import { FocusCarouselSlide } from "./index-part-4";
import type { FocusCarouselProps, FocusCarouselGame } from "./index-part-1";

export function FocusCarousel({
  title,
  headerMeta,
  games,
  regionId,
  getItemId,
  getItemNavigationOverrides,
  onItemActivate,
  onCarouselItemOpenContextMenu,
  showRightFade = false,
  cardMode = "store",
  cardVariant = "vertical",
}: Readonly<FocusCarouselProps>) {
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: "start",
    containScroll: "trimSnaps",
    dragFree: true,
    duration: 14,
  });

  const handleViewportWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      if (!emblaApi) return;
      const horizontalDelta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.shiftKey
            ? event.deltaY
            : 0;
      if (Math.abs(horizontalDelta) < 8) return;
      event.preventDefault();
      if (horizontalDelta > 0) {
        emblaApi.scrollNext();
      } else {
        emblaApi.scrollPrev();
      }
    },
    [emblaApi]
  );
  const itemIdsSet = useMemo(() => {
    const set = new Set<string>();
    if (!getItemId) return set;
    for (const game of games) {
      set.add(getItemId(game));
    }
    return set;
  }, [games, getItemId]);

  const currentFocusId = useNavigationStore((state) =>
    state.currentFocusId && itemIdsSet.has(state.currentFocusId)
      ? state.currentFocusId
      : null
  );
  const rememberedFocusId = useNavigationStore((state) =>
    regionId
      ? (state.debugSnapshot.lastFocusedByRegionId[regionId] ?? null)
      : null
  );
  const lastAlignedFocusIdRef = useRef<string | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressPointerClickRef = useRef(false);
  const handleSlideFocused = useThresholdFocusScroll(emblaApi);
  const firstItemId = games[0] ? getItemId?.(games[0]) : undefined;
  const shouldBlockLeftExit = useLeftExitLock(firstItemId);
  const { renderedFadeSide, isFadeVisible } = useCarouselFade(
    showRightFade,
    emblaApi
  );
  const { canScrollPrev, canScrollNext } = useCarouselControls(emblaApi);

  useEffect(() => {
    const getFocusedIndex = (focusId: string | null) => {
      if (!focusId || !getItemId) return -1;

      return games.findIndex((game) => getItemId(game) === focusId);
    };

    const currentFocusedIndex = getFocusedIndex(currentFocusId);
    const targetFocusId = currentFocusedIndex === -1 ? rememberedFocusId : null;
    const focusedIndex = getFocusedIndex(targetFocusId);

    if (currentFocusedIndex !== -1) {
      lastAlignedFocusIdRef.current = null;
      return;
    }

    if (!emblaApi || focusedIndex === -1 || !targetFocusId) return;
    if (lastAlignedFocusIdRef.current === targetFocusId) return;

    const animationFrameId = globalThis.requestAnimationFrame(() => {
      const viewportMetrics = getViewportSlideMetrics(emblaApi);

      if (!viewportMetrics) return;

      const selectedPosition = Math.floor(viewportMetrics.visibleCount / 2) + 1;
      const maxStartIndex = Math.max(
        0,
        games.length - viewportMetrics.visibleCount
      );
      const targetStartIndex = Math.max(
        0,
        Math.min(focusedIndex - (selectedPosition - 1), maxStartIndex)
      );

      lastAlignedFocusIdRef.current = targetFocusId;

      if (viewportMetrics.firstVisibleIndex !== targetStartIndex) {
        emblaApi.scrollTo(targetStartIndex, true);
      }
    });

    return () => {
      globalThis.cancelAnimationFrame(animationFrameId);
    };
  }, [currentFocusId, emblaApi, games, getItemId, rememberedFocusId]);

  useEffect(() => {
    lastAlignedFocusIdRef.current = null;
  }, [games, rememberedFocusId]);

  const handleViewportPointerDownCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;

      pointerStartRef.current = { x: event.clientX, y: event.clientY };
      suppressPointerClickRef.current = false;
    },
    []
  );

  const handleViewportPointerMoveCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const pointerStart = pointerStartRef.current;

      if (!pointerStart) return;

      const deltaX = event.clientX - pointerStart.x;
      const deltaY = event.clientY - pointerStart.y;
      const movedEnoughHorizontally =
        Math.abs(deltaX) > CLICK_DRAG_THRESHOLD_PX &&
        Math.abs(deltaX) > Math.abs(deltaY);

      if (movedEnoughHorizontally) {
        suppressPointerClickRef.current = true;
      }
    },
    []
  );

  const handleViewportPointerEndCapture = useCallback(() => {
    pointerStartRef.current = null;
  }, []);

  const handleCardClick = useCallback(
    (game: FocusCarouselGame) => {
      if (suppressPointerClickRef.current) {
        suppressPointerClickRef.current = false;
        return;
      }

      onItemActivate?.(game);
    },
    [onItemActivate]
  );

  if (games.length === 0) return null;

  return (
    <section
      className="focus-carousel"
      aria-label={title}
      data-card-variant={cardVariant}
    >
      {title ? (
        <div className="focus-carousel__header">
          <h2 className="focus-carousel__title">{title}</h2>
          {headerMeta != null ? (
            <div className="focus-carousel__header-meta">{headerMeta}</div>
          ) : (
            <div className="focus-carousel__header-actions">
              <button
                type="button"
                className="focus-carousel__header-button"
                aria-label="Previous"
                disabled={!canScrollPrev}
                onClick={() => emblaApi?.scrollPrev()}
              >
                <CaretLeftIcon size={20} />
              </button>
              <button
                type="button"
                className="focus-carousel__header-button"
                aria-label="Next"
                disabled={!canScrollNext}
                onClick={() => emblaApi?.scrollNext()}
              >
                <CaretRightIcon size={20} />
              </button>
            </div>
          )}
        </div>
      ) : null}

      <div
        className="focus-carousel__viewport-wrapper"
        data-fade-side={renderedFadeSide ?? undefined}
        data-fade-visible={isFadeVisible || undefined}
      >
        <div
          className="focus-carousel__viewport"
          ref={emblaRef}
          style={{ cursor: "grab", userSelect: "none" }}
          onWheel={handleViewportWheel}
          onPointerDownCapture={handleViewportPointerDownCapture}
          onPointerMoveCapture={handleViewportPointerMoveCapture}
          onPointerUpCapture={handleViewportPointerEndCapture}
          onPointerCancelCapture={handleViewportPointerEndCapture}
        >
          <HorizontalFocusGroup
            className="focus-carousel__container"
            regionId={regionId}
            asChild
          >
            <div>
              {games.map((game, index) => {
                const itemId = getItemId?.(game);

                if (!itemId) {
                  return renderStaticSlide(game, cardMode, cardVariant);
                }

                const navigationOverrides = mergeNavigationOverrides(
                  getDefaultItemNavigationOverrides(index, games, getItemId),
                  mergeNavigationOverrides(
                    getItemNavigationOverrides?.(game, index, games) ?? {},
                    shouldBlockLeftExit && index === 0
                      ? {
                          left: {
                            type: "block",
                          },
                        }
                      : undefined
                  )
                );

                return (
                  <FocusCarouselSlide
                    key={itemId}
                    game={game}
                    index={index}
                    itemId={itemId}
                    cardMode={cardMode}
                    cardVariant={cardVariant}
                    navigationOverrides={navigationOverrides}
                    onCarouselItemOpenContextMenu={
                      onCarouselItemOpenContextMenu
                    }
                    onFocused={() => handleSlideFocused(index)}
                    onActivate={onItemActivate}
                    onCardClick={handleCardClick}
                  />
                );
              })}
            </div>
          </HorizontalFocusGroup>
        </div>
      </div>
    </section>
  );
}
