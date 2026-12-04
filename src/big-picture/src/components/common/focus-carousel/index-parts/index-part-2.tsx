import { useCallback, useEffect, useRef, useState } from "react";
import { useGamepad } from "../../../../hooks";
import { useNavigationStore } from "../../../../stores";
import { GamepadAxisType, GamepadButtonType } from "../../../../types";
import { getViewportSlideMetrics, LEFT_INPUT_HELD_THRESHOLD, FADE_TRANSITION_MS } from "./index-part-1";
import type { ResolvedEmblaApi, FadeSide, EmblaApi } from "./index-part-1";

export function syncThresholdFocusScroll(
  emblaApi: ResolvedEmblaApi,
  previousFocusedIndex: number | null,
  nextFocusedIndex: number
) {
  const didNotChange =
    previousFocusedIndex == null || previousFocusedIndex === nextFocusedIndex;

  if (didNotChange) return;

  const viewportMetrics = getViewportSlideMetrics(emblaApi);

  if (!viewportMetrics) return;

  const { firstVisibleIndex, visibleCount } = viewportMetrics;
  const visiblePositionOneBased = nextFocusedIndex - firstVisibleIndex + 1;
  const isMovingRight = nextFocusedIndex > previousFocusedIndex;
  const rightTriggerPosition = Math.max(1, Math.ceil(visibleCount / 2));
  const leftTriggerPosition = Math.min(
    visibleCount,
    Math.floor(visibleCount / 2) + 1
  );

  const isOutOfBounds =
    visiblePositionOneBased < 1 || visiblePositionOneBased > visibleCount;

  if (isOutOfBounds) {
    const selectedPosition = Math.floor(visibleCount / 2) + 1;
    const slideCount = emblaApi.slideNodes().length;
    const maxStartIndex = Math.max(0, slideCount - visibleCount);
    const targetStartIndex = Math.max(
      0,
      Math.min(nextFocusedIndex - (selectedPosition - 1), maxStartIndex)
    );

    if (viewportMetrics.firstVisibleIndex !== targetStartIndex) {
      emblaApi.scrollTo(targetStartIndex, true);
    }

    return;
  }

  const didScroll = isMovingRight
    ? visiblePositionOneBased > rightTriggerPosition && emblaApi.canScrollNext()
    : visiblePositionOneBased < leftTriggerPosition && emblaApi.canScrollPrev();

  if (!didScroll) return;

  if (isMovingRight) emblaApi.scrollNext();
  else emblaApi.scrollPrev();
}

export function getFadeSide(
  emblaApi: ResolvedEmblaApi | undefined,
  showRightFade: boolean
): FadeSide | null {
  if (!showRightFade || !emblaApi) return null;

  if (emblaApi.canScrollNext()) return "right";
  if (emblaApi.canScrollPrev()) return "left";

  return null;
}

export function useThresholdFocusScroll(emblaApi: EmblaApi) {
  const lastFocusedIndexRef = useRef<number | null>(null);

  return useCallback(
    (nextFocusedIndex: number) => {
      const previousFocusedIndex = lastFocusedIndexRef.current;
      lastFocusedIndexRef.current = nextFocusedIndex;

      if (!emblaApi) return;

      syncThresholdFocusScroll(
        emblaApi,
        previousFocusedIndex,
        nextFocusedIndex
      );
    },
    [emblaApi]
  );
}

export function useLeftExitLock(firstItemId: string | undefined) {
  const currentFocusId = useNavigationStore((state) =>
    firstItemId !== undefined && state.currentFocusId === firstItemId
      ? state.currentFocusId
      : null
  );
  const { getAxisValue, isButtonPressed } = useGamepad();
  const [isKeyboardLeftHeld, setIsKeyboardLeftHeld] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const isFirstItemFocused =
    firstItemId !== undefined && currentFocusId === firstItemId;
  const isLeftHeld =
    isKeyboardLeftHeld ||
    isButtonPressed(GamepadButtonType.DPAD_LEFT) ||
    getAxisValue(GamepadAxisType.LEFT_STICK_X) <= LEFT_INPUT_HELD_THRESHOLD;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();

      if (event.key === "ArrowLeft" || key === "a") {
        setIsKeyboardLeftHeld(true);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();

      if (event.key === "ArrowLeft" || key === "a") {
        setIsKeyboardLeftHeld(false);
      }
    };

    const handleWindowBlur = () => {
      setIsKeyboardLeftHeld(false);
    };

    globalThis.addEventListener("keydown", handleKeyDown);
    globalThis.addEventListener("keyup", handleKeyUp);
    globalThis.addEventListener("blur", handleWindowBlur);

    return () => {
      globalThis.removeEventListener("keydown", handleKeyDown);
      globalThis.removeEventListener("keyup", handleKeyUp);
      globalThis.removeEventListener("blur", handleWindowBlur);
    };
  }, []);

  useEffect(() => {
    if (!isLeftHeld) {
      setIsLocked(false);
      return;
    }

    if (isFirstItemFocused) {
      setIsLocked(true);
    }
  }, [isFirstItemFocused, isLeftHeld]);

  return isLocked;
}

export function useFadePresence(fadeSide: FadeSide | null) {
  const [renderedFadeSide, setRenderedFadeSide] = useState<FadeSide | null>(
    null
  );
  const [isFadeVisible, setIsFadeVisible] = useState(false);
  const fadeTimeoutRef = useRef<ReturnType<
    typeof globalThis.setTimeout
  > | null>(null);
  const fadeFrameRef = useRef<number | null>(null);

  const clearPendingFade = useCallback(() => {
    if (fadeTimeoutRef.current != null) {
      globalThis.clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
    }

    if (fadeFrameRef.current != null) {
      globalThis.cancelAnimationFrame(fadeFrameRef.current);
      fadeFrameRef.current = null;
    }
  }, []);

  const scheduleFadeIn = useCallback(() => {
    fadeFrameRef.current = globalThis.requestAnimationFrame(() => {
      setIsFadeVisible(true);
      fadeFrameRef.current = null;
    });
  }, []);

  const showFade = useCallback(
    (nextFadeSide: FadeSide) => {
      setRenderedFadeSide(nextFadeSide);
      scheduleFadeIn();
    },
    [scheduleFadeIn]
  );

  useEffect(() => clearPendingFade, [clearPendingFade]);

  useEffect(() => {
    clearPendingFade();

    if (fadeSide == null) {
      setIsFadeVisible(false);

      if (renderedFadeSide == null) return;

      fadeTimeoutRef.current = globalThis.setTimeout(() => {
        setRenderedFadeSide(null);
        fadeTimeoutRef.current = null;
      }, FADE_TRANSITION_MS);

      return;
    }

    if (renderedFadeSide == null) showFade(fadeSide);
    if (renderedFadeSide === fadeSide) setIsFadeVisible(true);

    setIsFadeVisible(false);
    fadeTimeoutRef.current = globalThis.setTimeout(() => {
      showFade(fadeSide);
      fadeTimeoutRef.current = null;
    }, FADE_TRANSITION_MS);
  }, [clearPendingFade, fadeSide, renderedFadeSide, showFade]);

  return {
    renderedFadeSide,
    isFadeVisible,
  };
}
