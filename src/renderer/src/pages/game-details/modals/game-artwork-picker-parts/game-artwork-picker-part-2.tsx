import { useCallback, useEffect, useRef, useState } from "react";
import { INITIAL_SCROLLBAR_METRICS, SCROLL_END_PADDING, SCROLLBAR_MIN_THUMB_SIZE, SCROLL_STEP } from "./game-artwork-picker-part-1";
import type { ArtworkScrollbarProps } from "./game-artwork-picker-part-1";

export function ArtworkScrollbar({
  scrollRef,
  contentRef,
  scrollId,
  label,
}: Readonly<ArtworkScrollbarProps>) {
  const [metrics, setMetrics] = useState(INITIAL_SCROLLBAR_METRICS);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startScrollTop: number;
  } | null>(null);

  const updateMetrics = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;

    const scrollRange = Math.max(
      0,
      element.scrollHeight - element.clientHeight
    );
    const trackHeight = Math.max(0, element.clientHeight - SCROLL_END_PADDING);
    const isVisible = scrollRange > 0 && trackHeight > 0;

    if (!isVisible) {
      setMetrics(INITIAL_SCROLLBAR_METRICS);
      return;
    }

    const thumbHeight = Math.min(
      trackHeight,
      Math.max(
        SCROLLBAR_MIN_THUMB_SIZE,
        (element.clientHeight / element.scrollHeight) * trackHeight
      )
    );
    const thumbTravel = Math.max(0, trackHeight - thumbHeight);
    const thumbTop =
      scrollRange > 0
        ? Math.min(thumbTravel, (element.scrollTop / scrollRange) * thumbTravel)
        : 0;

    setMetrics({
      isVisible,
      scrollRange,
      scrollTop: element.scrollTop,
      thumbHeight,
      thumbTop,
      thumbTravel,
    });
  }, [scrollRef]);

  useEffect(() => {
    const scrollElement = scrollRef.current;
    const contentElement = contentRef.current;
    if (!scrollElement || !contentElement) return;

    updateMetrics();

    const resizeObserver = new ResizeObserver(updateMetrics);
    resizeObserver.observe(scrollElement);
    resizeObserver.observe(contentElement);
    scrollElement.addEventListener("scroll", updateMetrics, { passive: true });

    return () => {
      resizeObserver.disconnect();
      scrollElement.removeEventListener("scroll", updateMetrics);
    };
  }, [contentRef, scrollRef, updateMetrics]);

  const scrollToThumbPosition = (thumbTop: number) => {
    const element = scrollRef.current;
    if (!element || metrics.thumbTravel <= 0) return;

    const clampedThumbTop = Math.max(
      0,
      Math.min(metrics.thumbTravel, thumbTop)
    );
    element.scrollTop =
      (clampedThumbTop / metrics.thumbTravel) * metrics.scrollRange;
  };

  const handleTrackPointerDown = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (event.target !== event.currentTarget) return;

    event.preventDefault();
    const trackRect = event.currentTarget.getBoundingClientRect();
    scrollToThumbPosition(
      event.clientY - trackRect.top - metrics.thumbHeight / 2
    );
  };

  const handleThumbPointerDown = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    const element = scrollRef.current;
    if (!element) return;

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStateRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScrollTop: element.scrollTop,
    };
  };

  const handleThumbPointerMove = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    const element = scrollRef.current;
    const dragState = dragStateRef.current;
    if (
      !element ||
      dragState?.pointerId !== event.pointerId ||
      metrics.thumbTravel <= 0
    ) {
      return;
    }

    const scrollDelta =
      ((event.clientY - dragState.startY) / metrics.thumbTravel) *
      metrics.scrollRange;
    element.scrollTop = dragState.startScrollTop + scrollDelta;
  };

  const handleThumbPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.pointerId !== event.pointerId) return;

    dragStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    if (!element) return;

    event.preventDefault();
    event.stopPropagation();
    let scrollDelta = event.deltaY;

    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
      scrollDelta *= SCROLL_STEP;
    } else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
      scrollDelta *= element.clientHeight;
    }

    element.scrollTop += scrollDelta;
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    if (!element) return;

    let nextScrollTop: number | null = null;

    switch (event.key) {
      case "ArrowUp":
        nextScrollTop = element.scrollTop - SCROLL_STEP;
        break;
      case "ArrowDown":
        nextScrollTop = element.scrollTop + SCROLL_STEP;
        break;
      case "PageUp":
        nextScrollTop = element.scrollTop - element.clientHeight;
        break;
      case "PageDown":
        nextScrollTop = element.scrollTop + element.clientHeight;
        break;
      case "Home":
        nextScrollTop = 0;
        break;
      case "End":
        nextScrollTop = metrics.scrollRange;
        break;
      default:
        return;
    }

    event.preventDefault();
    element.scrollTop = nextScrollTop;
  };

  if (!metrics.isVisible) return null;

  return (
    <div
      className="game-artwork__scrollbar"
      style={{ bottom: `${SCROLL_END_PADDING}px` }}
      role="scrollbar"
      tabIndex={0}
      aria-controls={scrollId}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={Math.round(metrics.scrollRange)}
      aria-valuenow={Math.round(metrics.scrollTop)}
      onPointerDown={handleTrackPointerDown}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
    >
      <div
        className="game-artwork__scrollbar-thumb"
        style={{
          height: `${metrics.thumbHeight}px`,
          transform: `translateY(${metrics.thumbTop}px)`,
        }}
        onPointerDown={handleThumbPointerDown}
        onPointerMove={handleThumbPointerMove}
        onPointerUp={handleThumbPointerEnd}
        onPointerCancel={handleThumbPointerEnd}
      />
    </div>
  );
}
