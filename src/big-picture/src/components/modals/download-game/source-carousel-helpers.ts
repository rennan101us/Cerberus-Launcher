import {
  PARTIAL_VISIBLE_SOURCE_RATIO,
  SLIDE_MEASUREMENT_EPSILON_PX,
  type ResolvedSourceCarouselEmblaApi,
} from "./download-game-types";

export function getSourceTrackPadding(
  viewportWidth: number,
  slideWidth: number
) {
  if (viewportWidth <= 0 || slideWidth <= 0) return 0;

  return Math.max(0, viewportWidth / 2 - slideWidth / 2);
}

function getSourceSlideStep(slideRects: DOMRect[]) {
  if (slideRects.length <= 1) return slideRects[0]?.width ?? 0;

  const step = slideRects[1].left - slideRects[0].left;

  if (step <= SLIDE_MEASUREMENT_EPSILON_PX) {
    return slideRects[0]?.width ?? 0;
  }

  return step;
}

function getSourceViewportSlideMetrics(
  emblaApi: ResolvedSourceCarouselEmblaApi,
  viewportElement: HTMLElement
) {
  const slideNodes = emblaApi.slideNodes();
  const viewportRect = viewportElement.getBoundingClientRect();
  const slideRects = slideNodes.map((slideNode) =>
    slideNode.getBoundingClientRect()
  );

  if (slideRects.length === 0) return null;

  const slideWidth = slideRects[0]?.width ?? 0;
  const slideStep = getSourceSlideStep(slideRects);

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
        slideRect.width * PARTIAL_VISIBLE_SOURCE_RATIO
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
    Math.min(visibleIndexes.length, slideRects.length - firstVisibleIndex)
  );

  return {
    firstVisibleIndex,
    visibleCount,
    visibleIndexes,
    viewportRect,
    slideRects,
  };
}

function getSourceTargetStartIndex(
  focusedIndex: number,
  visibleCount: number,
  slideCount: number
) {
  const selectedPosition = Math.floor(visibleCount / 2) + 1;
  const maxStartIndex = Math.max(0, slideCount - visibleCount);

  return Math.max(
    0,
    Math.min(focusedIndex - (selectedPosition - 1), maxStartIndex)
  );
}

function nudgeClippedFocusedSource(
  emblaApi: ResolvedSourceCarouselEmblaApi,
  viewportElement: HTMLElement,
  focusedIndex: number
) {
  const focusedSlideNode = emblaApi.slideNodes()[focusedIndex];

  if (!focusedSlideNode) return;

  const viewportRect = viewportElement.getBoundingClientRect();
  const focusedSlideRect = focusedSlideNode.getBoundingClientRect();
  const rightOverflow =
    focusedSlideRect.right - viewportRect.right + SLIDE_MEASUREMENT_EPSILON_PX;
  const leftOverflow =
    viewportRect.left - focusedSlideRect.left + SLIDE_MEASUREMENT_EPSILON_PX;
  let deltaX = 0;

  if (rightOverflow > SLIDE_MEASUREMENT_EPSILON_PX) {
    deltaX = -rightOverflow;
  } else if (leftOverflow > SLIDE_MEASUREMENT_EPSILON_PX) {
    deltaX = leftOverflow;
  }

  if (Math.abs(deltaX) <= SLIDE_MEASUREMENT_EPSILON_PX) return;

  const internalEngine = emblaApi.internalEngine();
  const signedDistance = internalEngine.axis.direction(deltaX);

  internalEngine.scrollTo.distance(signedDistance, false);
}

function scrollToRestoreFocus(
  emblaApi: ResolvedSourceCarouselEmblaApi,
  viewportElement: HTMLElement,
  nextFocusedIndex: number,
  firstVisibleIndex: number,
  rightTriggerPosition: number,
  targetStartIndex: number
) {
  if (nextFocusedIndex <= rightTriggerPosition) {
    if (firstVisibleIndex !== 0) {
      emblaApi.scrollTo(0, true);
    }
  } else if (firstVisibleIndex !== targetStartIndex) {
    emblaApi.scrollTo(targetStartIndex, true);
  }

  globalThis.requestAnimationFrame(() => {
    nudgeClippedFocusedSource(emblaApi, viewportElement, nextFocusedIndex);
  });
}

function handleNudgeIfClipped(
  emblaApi: ResolvedSourceCarouselEmblaApi,
  viewportElement: HTMLElement,
  nextFocusedIndex: number,
  isClippedOnLeft: boolean,
  isClippedOnRight: boolean
) {
  if (isClippedOnLeft || isClippedOnRight) {
    nudgeClippedFocusedSource(emblaApi, viewportElement, nextFocusedIndex);
  }
}

function scrollToOutOfBounds(
  emblaApi: ResolvedSourceCarouselEmblaApi,
  viewportElement: HTMLElement,
  nextFocusedIndex: number,
  firstVisibleIndex: number,
  targetStartIndex: number
) {
  if (firstVisibleIndex !== targetStartIndex) {
    emblaApi.scrollTo(targetStartIndex, true);
    globalThis.requestAnimationFrame(() => {
      nudgeClippedFocusedSource(emblaApi, viewportElement, nextFocusedIndex);
    });
    return;
  }

  nudgeClippedFocusedSource(emblaApi, viewportElement, nextFocusedIndex);
}

function scrollInDirection(
  emblaApi: ResolvedSourceCarouselEmblaApi,
  viewportElement: HTMLElement,
  nextFocusedIndex: number,
  previousFocusedIndex: number
) {
  const isMovingRight = nextFocusedIndex > previousFocusedIndex;
  const didScroll = isMovingRight
    ? emblaApi.canScrollNext()
    : emblaApi.canScrollPrev();

  if (!didScroll) return;

  if (isMovingRight) {
    emblaApi.scrollNext();
  } else {
    emblaApi.scrollPrev();
  }

  globalThis.requestAnimationFrame(() => {
    nudgeClippedFocusedSource(emblaApi, viewportElement, nextFocusedIndex);
  });
}

export function syncSourceThresholdFocusScroll(
  emblaApi: ResolvedSourceCarouselEmblaApi,
  viewportElement: HTMLElement,
  previousFocusedIndex: number | null,
  nextFocusedIndex: number,
  restoreFocus = false
) {
  const viewportMetrics = getSourceViewportSlideMetrics(
    emblaApi,
    viewportElement
  );

  if (!viewportMetrics) return;

  const {
    firstVisibleIndex,
    visibleCount,
    visibleIndexes,
    viewportRect,
    slideRects,
  } = viewportMetrics;
  const slideCount = slideRects.length;
  const rightTriggerPosition = Math.max(1, Math.ceil(visibleCount / 2));
  const leftTriggerPosition = Math.min(
    visibleCount,
    Math.floor(visibleCount / 2) + 1
  );
  const visiblePositionOneBased = nextFocusedIndex - firstVisibleIndex + 1;
  const isOutOfBounds =
    visiblePositionOneBased < 1 || visiblePositionOneBased > visibleCount;
  const focusedSlideRect = slideRects[nextFocusedIndex];
  const isClippedOnLeft =
    focusedSlideRect &&
    focusedSlideRect.left + SLIDE_MEASUREMENT_EPSILON_PX < viewportRect.left;
  const isClippedOnRight =
    focusedSlideRect &&
    focusedSlideRect.right - SLIDE_MEASUREMENT_EPSILON_PX > viewportRect.right;
  const targetStartIndex = getSourceTargetStartIndex(
    nextFocusedIndex,
    visibleCount,
    slideCount
  );
  const isWithinInitialWindow =
    firstVisibleIndex === 0 && nextFocusedIndex <= rightTriggerPosition;

  if (restoreFocus) {
    scrollToRestoreFocus(
      emblaApi,
      viewportElement,
      nextFocusedIndex,
      firstVisibleIndex,
      rightTriggerPosition,
      targetStartIndex
    );
    return;
  }

  const didNotChange =
    previousFocusedIndex == null || previousFocusedIndex === nextFocusedIndex;

  if (didNotChange) return;

  if (isWithinInitialWindow) {
    handleNudgeIfClipped(
      emblaApi,
      viewportElement,
      nextFocusedIndex,
      isClippedOnLeft,
      isClippedOnRight
    );
    return;
  }

  if (isOutOfBounds) {
    scrollToOutOfBounds(
      emblaApi,
      viewportElement,
      nextFocusedIndex,
      firstVisibleIndex,
      targetStartIndex
    );
    return;
  }

  const isMovingRight = nextFocusedIndex > previousFocusedIndex;
  const shouldScroll = isMovingRight
    ? visiblePositionOneBased > rightTriggerPosition
    : visiblePositionOneBased < leftTriggerPosition;

  if (shouldScroll) {
    scrollInDirection(
      emblaApi,
      viewportElement,
      nextFocusedIndex,
      previousFocusedIndex
    );
    return;
  }

  const visiblePosition = visibleIndexes.indexOf(nextFocusedIndex);

  if (visiblePosition !== -1 && (isClippedOnLeft || isClippedOnRight)) {
    nudgeClippedFocusedSource(emblaApi, viewportElement, nextFocusedIndex);
  }
}
