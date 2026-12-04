import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import type { GalleryMediaItem, GalleryVideoSource } from "../gallery-slider";
import { HLS_VIDEO_TYPE } from "../gallery-media-sources";
import { STORYBOARD_FRAMES, STORYBOARD_FRAME_WIDTH, hasDuration, STORYBOARD_SEEK_TIMEOUT_MS, STORYBOARD_FRAME_CENTER, STORYBOARD_SEEK_TOLERANCE_SECONDS, STORYBOARD_MAX_BUFFER_SECONDS, STORYBOARD_MAX_MAX_BUFFER_SECONDS } from "./gallery-video-player-part-1";

export function useSeekPreview(item: GalleryMediaItem, sources: GalleryVideoSource[]) {
  const sourceRef = useRef<HTMLVideoElement | null>(null);
  const [sourceElement, setSourceElement] = useState<HTMLVideoElement | null>(
    null
  );
  const setSourceRef = useCallback((element: HTMLVideoElement | null) => {
    sourceRef.current = element;
    setSourceElement(element);
  }, []);
  const displayRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<(HTMLCanvasElement | undefined)[]>([]);
  const skippedRef = useRef(new Set<number>());
  const requestedRef = useRef<number | null>(null);
  const capturingRef = useRef<number | null>(null);
  const cursorRef = useRef(0);
  const timeoutRef = useRef<number>();
  const [active, setActive] = useState(false);
  const [ready, setReady] = useState(false);

  const storyboard = useMemo(() => {
    const showFrame = (index: number) => {
      const frame = framesRef.current[index];
      const display = displayRef.current;
      if (!frame || !display) return;

      if (display.width !== frame.width || display.height !== frame.height) {
        display.width = frame.width;
        display.height = frame.height;
      }
      display.getContext("2d")?.drawImage(frame, 0, 0);
      setReady(true);
    };

    const showNearestFrame = (index: number) => {
      for (let distance = 0; distance < STORYBOARD_FRAMES; distance++) {
        if (framesRef.current[index - distance]) {
          showFrame(index - distance);
          return;
        }
        if (framesRef.current[index + distance]) {
          showFrame(index + distance);
          return;
        }
      }
    };

    const nextIndex = () => {
      const frames = framesRef.current;
      const requested = requestedRef.current;
      if (requested !== null && !frames[requested]) return requested;

      for (let step = 0; step < STORYBOARD_FRAMES; step++) {
        const index = (cursorRef.current + step) % STORYBOARD_FRAMES;
        if (!frames[index] && !skippedRef.current.has(index)) return index;
      }
      return null;
    };

    const capture = () => {
      const video = sourceRef.current;
      const index = capturingRef.current;
      if (!video || index === null) return;

      window.clearTimeout(timeoutRef.current);
      capturingRef.current = null;

      if (video.videoWidth && video.videoHeight) {
        const canvas = document.createElement("canvas");
        canvas.width = STORYBOARD_FRAME_WIDTH;
        canvas.height = Math.round(
          (STORYBOARD_FRAME_WIDTH * video.videoHeight) / video.videoWidth
        );
        canvas
          .getContext("2d")
          ?.drawImage(video, 0, 0, canvas.width, canvas.height);
        framesRef.current[index] = canvas;
        cursorRef.current = (index + 1) % STORYBOARD_FRAMES;

        if (requestedRef.current !== null) {
          showNearestFrame(requestedRef.current);
        }
      }

      pump();
    };

    const pump = () => {
      const video = sourceRef.current;
      if (!video || capturingRef.current !== null) return;
      if (video.readyState < HTMLMediaElement.HAVE_METADATA) return;
      if (!hasDuration(video.duration)) return;

      const index = nextIndex();
      if (index === null) return;

      capturingRef.current = index;
      timeoutRef.current = window.setTimeout(() => {
        skippedRef.current.add(index);
        capturingRef.current = null;
        if (requestedRef.current === index) requestedRef.current = null;
        pump();
      }, STORYBOARD_SEEK_TIMEOUT_MS);

      const target =
        ((index + STORYBOARD_FRAME_CENTER) / STORYBOARD_FRAMES) *
        video.duration;
      if (
        Math.abs(video.currentTime - target) <
          STORYBOARD_SEEK_TOLERANCE_SECONDS &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      ) {
        capture();
        return;
      }
      video.currentTime = target;
    };

    const request = (ratio: number) => {
      const index = Math.min(
        STORYBOARD_FRAMES - 1,
        Math.max(0, Math.floor(ratio * STORYBOARD_FRAMES))
      );
      requestedRef.current = index;
      skippedRef.current.delete(index);
      showNearestFrame(index);
      pump();
    };

    const reset = () => {
      window.clearTimeout(timeoutRef.current);
      framesRef.current = [];
      skippedRef.current.clear();
      capturingRef.current = null;
      cursorRef.current = 0;
    };

    return { capture, pump, request, reset };
  }, []);

  useEffect(() => {
    const video = sourceElement;
    if (!active || !video) return undefined;

    if (
      item.videoType === HLS_VIDEO_TYPE &&
      item.videoSrc &&
      Hls.isSupported()
    ) {
      const hls = new Hls({
        enableWorker: true,
        maxBufferLength: STORYBOARD_MAX_BUFFER_SECONDS,
        maxMaxBufferLength: STORYBOARD_MAX_MAX_BUFFER_SECONDS,
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const lowest = hls.levels.reduce(
          (best, level, index) =>
            level.bitrate < hls.levels[best].bitrate ? index : best,
          0
        );
        hls.currentLevel = lowest;
      });

      hls.loadSource(item.videoSrc);
      hls.attachMedia(video);

      return () => {
        storyboard.reset();
        hls.destroy();
      };
    }

    const src = sources.at(-1)?.src ?? item.videoSrc;
    if (!src) return undefined;

    video.src = src;

    return () => {
      storyboard.reset();
      video.removeAttribute("src");
      video.load();
    };
  }, [
    active,
    sourceElement,
    item.videoSrc,
    item.videoType,
    sources,
    storyboard,
  ]);

  const preview = useCallback(
    (ratio: number) => {
      setActive(true);
      storyboard.request(ratio);
    },
    [storyboard]
  );

  const sourceHandlers = {
    onLoadedMetadata: storyboard.pump,
    onSeeked: storyboard.capture,
  };

  return {
    sourceRef: setSourceRef,
    displayRef,
    ready,
    preview,
    sourceHandlers,
  };
}
