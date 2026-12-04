import { useCallback, useEffect } from "react";
import type { UserFriend } from "@types";
import { useNavigationScreenActions } from "../../../hooks";
import { useVirtualKeyboardStore } from "../../../stores";

export const CERBERUS_AI_FRIEND: UserFriend = {
  id: "cerberus-ai",
  displayName: "Cerberus AI",
  profileImageUrl: null,
  backgroundImageUrl: null,
  currentGame: null,
  isOnline: true,
  isOfficial: true,
};

export const CHAT_DOCK_LAYER_ID = "big-picture-chat-dock-layer";

export const CHAT_DOCK_REGION_ID = "big-picture-chat-dock-region";

export const FOCUSABLE_SELECTOR = [
  "button:not(:disabled)",
  "a[href]",
  'input:not(:disabled):not([type="hidden"])',
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  '[role="button"]:not([aria-disabled="true"])',
  '[role="menuitem"]:not([aria-disabled="true"])',
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

export function getVisibleFocusableControls(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  const elements = Array.from(
    root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  );
  return elements.filter((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = globalThis.window.getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  });
}

export function findSpatialNeighbor(
  current: HTMLElement,
  candidates: HTMLElement[],
  direction: "up" | "down" | "left" | "right"
): HTMLElement | null {
  const rect = current.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    if (candidate === current) continue;
    const r = candidate.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    if (direction === "up" && dy >= -4) continue;
    if (direction === "down" && dy <= 4) continue;
    if (direction === "left" && dx >= -4) continue;
    if (direction === "right" && dx <= 4) continue;

    const primary =
      direction === "up" || direction === "down" ? Math.abs(dy) : Math.abs(dx);
    const secondary =
      direction === "up" || direction === "down" ? Math.abs(dx) : Math.abs(dy);
    const score = primary + secondary * 2.5;

    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  if (best) return best;

  const idx = candidates.indexOf(current);
  if (idx === -1) return candidates[0] ?? null;
  if (direction === "down" || direction === "right") {
    return candidates[(idx + 1) % candidates.length] ?? null;
  }
  return candidates[(idx - 1 + candidates.length) % candidates.length] ?? null;
}

export interface BigPictureChatDockProps {
  open: boolean;
  initialFriendId?: string | null;
  onClose: () => void;
}

export function BigPictureChatDockGamepadController({
  dockRef,
  activeFriend,
  onBackToFriends,
  onClose,
}: Readonly<{
  dockRef: React.RefObject<HTMLElement | null>;
  activeFriend: UserFriend | null;
  onBackToFriends: () => void;
  onClose: () => void;
}>) {
  const focusControl = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    dockRef.current
      ?.querySelectorAll<HTMLElement>('[data-focus-visible="true"]')
      .forEach((prev) => prev.removeAttribute("data-focus-visible"));
    el.setAttribute("data-focus-visible", "true");
    el.focus({ preventScroll: false });
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [dockRef]);

  useEffect(() => {
    const syncInitialFocus = () => {
      const dock = dockRef.current;
      if (!dock) return;
      const items = getVisibleFocusableControls(dock);
      if (items.length === 0) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && dock.contains(activeEl)) {
        focusControl(activeEl);
        return;
      }
      focusControl(items[0]!);
    };

    const raf = requestAnimationFrame(syncInitialFocus);
    const retryTimer = window.setTimeout(syncInitialFocus, 180);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(retryTimer);
    };
  }, [activeFriend, dockRef, focusControl]);

  const move = useCallback(
    (direction: "up" | "down" | "left" | "right") => {
      if (useVirtualKeyboardStore.getState().target !== null) return false;
      const items = getVisibleFocusableControls(dockRef.current);
      if (items.length === 0) return true;
      const activeEl = document.activeElement as HTMLElement | null;
      if (!activeEl || !dockRef.current?.contains(activeEl)) {
        focusControl(items[0]!);
        return true;
      }
      const next = findSpatialNeighbor(activeEl, items, direction);
      focusControl(next);
      return true;
    },
    [dockRef, focusControl]
  );

  const activate = useCallback(() => {
    if (useVirtualKeyboardStore.getState().target !== null) return false;
    const activeEl = document.activeElement as HTMLElement | null;
    if (!activeEl || !dockRef.current?.contains(activeEl)) {
      const items = getVisibleFocusableControls(dockRef.current);
      if (items[0]) {
        focusControl(items[0]);
      }
      return true;
    }

    const tag = activeEl.tagName.toLowerCase();
    if (tag === "select") {
      const sel = activeEl as HTMLSelectElement;
      if (sel.options.length > 0) {
        sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return true;
    }
    if (
      (tag === "input" &&
        !["checkbox", "radio", "button", "submit"].includes(
          (activeEl as HTMLInputElement).type
        )) ||
      tag === "textarea"
    ) {
      useVirtualKeyboardStore.getState().openKeyboard?.(activeEl);
      return true;
    }

    activeEl.click();
    return true;
  }, [dockRef, focusControl]);

  const handleBack = useCallback(() => {
    if (useVirtualKeyboardStore.getState().target !== null) return false;
    if (activeFriend) {
      onBackToFriends();
      return true;
    }
    onClose();
    return true;
  }, [activeFriend, onBackToFriends, onClose]);

  useNavigationScreenActions({
    press: {
      a: activate,
      b: handleBack,
    },
    direction: {
      up: () => move("up"),
      down: () => move("down"),
      left: () => move("left"),
      right: () => move("right"),
    },
  });

  return null;
}
