import { useCallback, useRef, useState } from "react";
import { clamp } from "./gallery-video-player-part-1";

export function usePointerRatio(
  onChange: (ratio: number) => void,
  onStart?: () => void,
  onEnd?: () => void
) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const ratioFromEvent = useCallback((event: React.PointerEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return clamp((event.clientX - rect.left) / rect.width);
  }, []);

  const finish = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
    onEnd?.();
  };

  const handlers = {
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
      onStart?.();
      onChange(ratioFromEvent(event));
    },
    onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      onChange(ratioFromEvent(event));
    },
    onPointerUp: finish,
    onPointerCancel: finish,
  };

  return { ref, dragging, handlers, ratioFromEvent };
}
