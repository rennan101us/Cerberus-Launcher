import { useCallback, useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";

export interface HeadPatHeartParticle {
  id: number;
  xPercent: number;
  yPercent: number;
  size: number;
  driftX: number;
  rotation: number;
  durationMs: number;
  variant: "accent" | "crimson" | "rose";
}

export interface HeadPatMotionSample {
  clientX: number;
  clientY: number;
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">;
  now?: number;
}

export interface HeadPatTrackerConfig {
  headZoneMaxRatio: number;
  activateDistancePx: number;
  heartsThresholdPx: number;
  heartSpawnIntervalMs: number;
  maxActiveHearts: number;
  releaseDelayMs: number;
}

export const DEFAULT_HEAD_PAT_CONFIG: HeadPatTrackerConfig = {
  headZoneMaxRatio: 0.48,
  activateDistancePx: 0,
  heartsThresholdPx: 140,
  heartSpawnIntervalMs: 240,
  maxActiveHearts: 10,
  releaseDelayMs: 750,
};

const HEART_VARIANTS: ReadonlyArray<HeadPatHeartParticle["variant"]> = [
  "accent",
  "crimson",
  "rose",
];

export interface HeadPatEngineState {
  lastPoint: { x: number; y: number } | null;
  patDistancePx: number;
  rubDistancePx: number;
  lastHeartAt: number;
  nextHeartId: number;
  isHeadPatting: boolean;
}

export function createHeadPatEngineState(): HeadPatEngineState {
  return {
    lastPoint: null,
    patDistancePx: 0,
    rubDistancePx: 0,
    lastHeartAt: 0,
    nextHeartId: 1,
    isHeadPatting: false,
  };
}

export interface HeadPatStepResult {
  inHeadZone: boolean;
  isHeadPatting: boolean;
  spawnedHeart: HeadPatHeartParticle | null;
}

export function processHeadPatMotion(
  engine: HeadPatEngineState,
  sample: HeadPatMotionSample,
  activeHeartCount: number,
  config: HeadPatTrackerConfig = DEFAULT_HEAD_PAT_CONFIG,
  rng: () => number = Math.random
): HeadPatStepResult {
  const { clientX, clientY, rect } = sample;
  const now = sample.now ?? Date.now();

  if (rect.width <= 0 || rect.height <= 0) {
    return {
      inHeadZone: false,
      isHeadPatting: engine.isHeadPatting,
      spawnedHeart: null,
    };
  }

  const relX = (clientX - rect.left) / rect.width;
  const relY = (clientY - rect.top) / rect.height;
  const inHeadZone =
    relX >= 0.08 && relX <= 0.92 && relY >= 0 && relY <= config.headZoneMaxRatio;

  if (!inHeadZone) {
    engine.lastPoint = null;
    return {
      inHeadZone: false,
      isHeadPatting: engine.isHeadPatting,
      spawnedHeart: null,
    };
  }

  if (!engine.lastPoint) {
    engine.lastPoint = { x: clientX, y: clientY };
    if (config.activateDistancePx <= 0) {
      engine.isHeadPatting = true;
    }
    return {
      inHeadZone: true,
      isHeadPatting: engine.isHeadPatting,
      spawnedHeart: null,
    };
  }

  const dx = clientX - engine.lastPoint.x;
  const dy = clientY - engine.lastPoint.y;
  const stepDistance = Math.hypot(dx, dy);
  engine.lastPoint = { x: clientX, y: clientY };

  if (stepDistance < 1) {
    return {
      inHeadZone: true,
      isHeadPatting: engine.isHeadPatting,
      spawnedHeart: null,
    };
  }

  engine.patDistancePx += stepDistance;
  engine.rubDistancePx += stepDistance;

  if (engine.patDistancePx >= config.activateDistancePx) {
    engine.isHeadPatting = true;
  }

  let spawnedHeart: HeadPatHeartParticle | null = null;
  if (
    engine.isHeadPatting &&
    engine.rubDistancePx >= config.heartsThresholdPx &&
    activeHeartCount < config.maxActiveHearts &&
    now - engine.lastHeartAt >= config.heartSpawnIntervalMs
  ) {
    engine.lastHeartAt = now;
    const jitterX = (rng() - 0.5) * 16;
    const clampedX = Math.max(14, Math.min(86, relX * 100 + jitterX));
    const clampedY = Math.max(6, Math.min(44, relY * 100 - 4));
    const variant =
      HEART_VARIANTS[Math.floor(rng() * HEART_VARIANTS.length)] ?? "accent";

    spawnedHeart = {
      id: engine.nextHeartId++,
      xPercent: clampedX,
      yPercent: clampedY,
      size: Math.round(12 + rng() * 8),
      driftX: Math.round((rng() - 0.5) * 34),
      rotation: Math.round((rng() - 0.5) * 28),
      durationMs: Math.round(1150 + rng() * 400),
      variant,
    };
  }

  return {
    inHeadZone: true,
    isHeadPatting: engine.isHeadPatting,
    spawnedHeart,
  };
}

export function useCerberusHeadPat(enabled = true) {
  const [isHeadPatting, setIsHeadPatting] = useState(false);
  const [hearts, setHearts] = useState<HeadPatHeartParticle[]>([]);

  const engineRef = useRef<HeadPatEngineState>(createHeadPatEngineState());
  const activeHeartCountRef = useRef(0);
  const releaseTimerRef = useRef<number | null>(null);
  const heartTimersRef = useRef<Set<number>>(new Set());

  const clearReleaseTimer = useCallback(() => {
    if (releaseTimerRef.current !== null) {
      window.clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = null;
    }
  }, []);

  const resetPatState = useCallback(() => {
    clearReleaseTimer();
    engineRef.current.lastPoint = null;
    engineRef.current.patDistancePx = 0;
    engineRef.current.rubDistancePx = 0;
    engineRef.current.isHeadPatting = false;
    setIsHeadPatting(false);
  }, [clearReleaseTimer]);

  useEffect(() => {
    if (!enabled) {
      resetPatState();
    }
  }, [enabled, resetPatState]);

  useEffect(() => {
    return () => {
      clearReleaseTimer();
      heartTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      heartTimersRef.current.clear();
    };
  }, [clearReleaseTimer]);

  const scheduleRelease = useCallback(() => {
    clearReleaseTimer();
    releaseTimerRef.current = window.setTimeout(() => {
      resetPatState();
    }, DEFAULT_HEAD_PAT_CONFIG.releaseDelayMs);
  }, [clearReleaseTimer, resetPatState]);

  const handleMouseMove = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      if (!enabled) return;

      const rect = event.currentTarget.getBoundingClientRect();
      const result = processHeadPatMotion(
        engineRef.current,
        {
          clientX: event.clientX,
          clientY: event.clientY,
          rect,
        },
        activeHeartCountRef.current
      );

      if (result.inHeadZone && result.isHeadPatting) {
        setIsHeadPatting(true);
        scheduleRelease();
      }

      if (result.spawnedHeart) {
        const heart = result.spawnedHeart;
        activeHeartCountRef.current += 1;
        setHearts((prev) => [...prev, heart]);

        const timerId = window.setTimeout(() => {
          heartTimersRef.current.delete(timerId);
          activeHeartCountRef.current = Math.max(
            0,
            activeHeartCountRef.current - 1
          );
          setHearts((prev) => prev.filter((item) => item.id !== heart.id));
        }, heart.durationMs);
        heartTimersRef.current.add(timerId);
      }
    },
    [enabled, scheduleRelease]
  );

  const handleMouseLeave = useCallback(() => {
    engineRef.current.lastPoint = null;
    if (engineRef.current.isHeadPatting) {
      scheduleRelease();
    } else {
      resetPatState();
    }
  }, [resetPatState, scheduleRelease]);

  return {
    isHeadPatting,
    hearts,
    handleMouseMove,
    handleMouseLeave,
  };
}
