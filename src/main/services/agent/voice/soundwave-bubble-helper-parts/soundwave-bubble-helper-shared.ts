import type { Rectangle } from "electron";

export const BUBBLE_WIDTH = 328;

export const BUBBLE_GAP = 8;

export const DEFAULT_TOAST_DURATION_MS = 4500;

export const TOAST_FADE_MS = 1100;

export const MAX_VISIBLE_TOASTS = 4;

export const BASE_SOUNDWAVE_HEIGHT = 48;

export function computeScaleFromSoundwave(swBounds: Rectangle): number {
  const ratio = swBounds.height / BASE_SOUNDWAVE_HEIGHT;
  return Math.max(0.75, Math.min(1.6, Number.isFinite(ratio) ? ratio : 1));
}
