import { useEffect } from "react";
import { getNormalizedGamepads } from "@shared";
import { NavigationService } from "../../services";
import { useVirtualKeyboardStore } from "../../stores";
import { useGamepadRemapCaptureStore } from "../../stores/gamepad-remap-capture.store";
import { applyRightStickCurve } from "../../helpers/right-stick-scroll";

const MAX_SCROLL_SPEED_PX_PER_SEC = 1050;
const SCROLLABLE_OVERFLOW_VALUES = new Set(["auto", "scroll", "overlay"]);

export function isVerticallyScrollable(el: HTMLElement): boolean {
  if (el.scrollHeight <= el.clientHeight + 2) return false;
  const style = window.getComputedStyle(el);
  return SCROLLABLE_OVERFLOW_VALUES.has(style.overflowY);
}

export function isHorizontallyScrollable(el: HTMLElement): boolean {
  if (el.scrollWidth <= el.clientWidth + 2) return false;
  const style = window.getComputedStyle(el);
  return SCROLLABLE_OVERFLOW_VALUES.has(style.overflowX);
}

export function findNearestScrollableAncestor(
  start: HTMLElement | null,
  axis: "y" | "x"
): HTMLElement | null {
  let current: HTMLElement | null = start;
  while (current && current !== document.body && current !== document.documentElement) {
    if (axis === "y" ? isVerticallyScrollable(current) : isHorizontallyScrollable(current)) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

function isElementVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function findBestScrollableInside(
  root: ParentNode,
  axis: "y" | "x"
): HTMLElement | null {
  const candidates = Array.from(root.querySelectorAll<HTMLElement>("*"));
  let best: HTMLElement | null = null;
  let bestArea = 0;

  for (const el of candidates) {
    if (!isElementVisible(el)) continue;
    const ok =
      axis === "y" ? isVerticallyScrollable(el) : isHorizontallyScrollable(el);
    if (!ok) continue;

    const rect = el.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area > bestArea) {
      bestArea = area;
      best = el;
    }
  }

  return best;
}

function resolveActiveScrollTarget(axis: "y" | "x"): HTMLElement | null {
  const navigation = NavigationService.getInstance();
  const currentFocusId = navigation.getCurrentFocusId();
  const focusedByAttr = currentFocusId
    ? document.querySelector<HTMLElement>(
        `[data-focus-id="${CSS.escape(currentFocusId)}"]`
      )
    : null;
  const focusedEl =
    focusedByAttr ??
    (document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null);

  if (focusedEl) {
    const ancestor = findNearestScrollableAncestor(focusedEl, axis);
    if (ancestor) return ancestor;
  }

  // Fallback 1: topmost open modal or drawer
  const overlays = Array.from(
    document.querySelectorAll<HTMLElement>(
      '[role="dialog"], [aria-modal="true"], [data-bp-drawer="true"], .big-picture-chat-dock, .modal__content'
    )
  ).filter(isElementVisible);

  for (let i = overlays.length - 1; i >= 0; i -= 1) {
    const overlay = overlays[i];
    if (axis === "y" ? isVerticallyScrollable(overlay) : isHorizontallyScrollable(overlay)) {
      return overlay;
    }
    const inner = findBestScrollableInside(overlay, axis);
    if (inner) return inner;
  }

  // Fallback 2: main Big Picture content area
  const mainContent =
    document.querySelector<HTMLElement>(".big-picture__content") ?? document.body;
  if (axis === "y" ? isVerticallyScrollable(mainContent) : isHorizontallyScrollable(mainContent)) {
    return mainContent;
  }

  return findBestScrollableInside(mainContent, axis);
}

export function RightStickScrollBridge() {
  useEffect(() => {
    let rafId = 0;
    let lastTimestamp = performance.now();

    const tick = (now: number) => {
      const dtSeconds = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;

      const vkState = useVirtualKeyboardStore.getState() as {
        visible?: boolean;
        isOpen?: boolean;
      };
      const isVirtualKeyboardOpen = Boolean(vkState.visible ?? vkState.isOpen);
      const isRemapCapturing =
        useGamepadRemapCaptureStore.getState().isCapturing;
      if (!isVirtualKeyboardOpen && !isRemapCapturing) {
        const pads = getNormalizedGamepads();
        const pad = pads.find((p) => p && p.connected);
        if (pad && pad.axes.length >= 4) {
          const rx = applyRightStickCurve(pad.axes[2] ?? 0);
          const ry = applyRightStickCurve(pad.axes[3] ?? 0);

          if (ry !== 0) {
            const targetY = resolveActiveScrollTarget("y");
            if (targetY) {
              targetY.scrollTop += ry * MAX_SCROLL_SPEED_PX_PER_SEC * dtSeconds;
            }
          }

          if (rx !== 0 && Math.abs(rx) > Math.abs(ry) * 1.15) {
            const targetX = resolveActiveScrollTarget("x");
            if (targetX) {
              targetX.scrollLeft += rx * MAX_SCROLL_SPEED_PX_PER_SEC * dtSeconds;
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return null;
}
