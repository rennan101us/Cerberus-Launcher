import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { StoreProvider, UserFriend } from "@types";
import { CHAT_SIDEBAR_INITIAL_WIDTH, CHAT_SIDEBAR_WIDTH_STORAGE_KEY, clampChatSidebarWidth } from "../chat-sidebar-layout";
import type { ChatConversation } from "../chat-types";

export const readStoredWidth = () => {
  const stored = Number(localStorage.getItem(CHAT_SIDEBAR_WIDTH_STORAGE_KEY));
  return stored > 0
    ? clampChatSidebarWidth(stored)
    : CHAT_SIDEBAR_INITIAL_WIDTH;
};

export const DAY_MS = 24 * 60 * 60 * 1000;

export const WEEKDAY_LABEL_DAYS = 7;

export const ROW_MOVE_MS = 320;

export const ROW_MOVE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const getTranslateY = (element: HTMLElement) => {
  const { transform } = getComputedStyle(element);
  if (!transform || transform === "none") return 0;
  return new DOMMatrixReadOnly(transform).m42;
};

export function useRowReorderAnimation(rows: Map<string, HTMLElement>) {
  const lastTops = useRef(new Map<string, number>());
  const settleTimers = useRef(new Map<HTMLElement, number>());

  useEffect(() => {
    const timers = settleTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
    };
  }, []);

  useLayoutEffect(() => {
    const previous = lastTops.current;
    const next = new Map<string, number>();
    const moved: { element: HTMLElement; delta: number }[] = [];

    for (const [id, element] of rows) {
      const top = element.offsetTop;
      next.set(id, top);
      const before = previous.get(id);
      if (before !== undefined && before !== top) {
        moved.push({ element, delta: before - top + getTranslateY(element) });
      }
    }
    lastTops.current = next;

    if (moved.length === 0 || prefersReducedMotion()) return;

    for (const { element, delta } of moved) {
      element.style.transition = "none";
      element.style.transform = `translateY(${delta}px)`;
    }
    // Paints the rows at their old place before they start moving.
    void document.body.offsetHeight;

    requestAnimationFrame(() => {
      for (const { element } of moved) {
        element.style.transition = `transform ${ROW_MOVE_MS}ms ${ROW_MOVE_EASING}`;
        element.style.transform = "";
      }
    });

    for (const { element } of moved) {
      window.clearTimeout(settleTimers.current.get(element));
      settleTimers.current.set(
        element,
        window.setTimeout(() => {
          element.style.transition = "";
          settleTimers.current.delete(element);
        }, ROW_MOVE_MS)
      );
    }
  });
}

export function usePreviewTime() {
  const { t, i18n } = useTranslation("chat_window");

  return (iso: string | undefined): string | null => {
    if (!iso) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const daysAgo = Math.floor((startOfToday - date.getTime()) / DAY_MS) + 1;

    if (date.getTime() >= startOfToday) {
      return date.toLocaleTimeString(i18n.language, {
        hour: "2-digit",
        minute: "2-digit",
      });
    }
    if (daysAgo === 1) return t("yesterday");
    if (daysAgo < WEEKDAY_LABEL_DAYS) {
      return date.toLocaleDateString(i18n.language, { weekday: "short" });
    }
    return date.toLocaleDateString(i18n.language, {
      day: "numeric",
      month: "short",
    });
  };
}

export const getFriendProvider = (friend: UserFriend): StoreProvider | null => {
  if (friend.provider) return friend.provider;
  if (friend.id.startsWith("steam:")) return "steam";
  if (friend.id.startsWith("epic:")) return "epic";
  return null;
};

export interface ChatSidebarRowProps {
  conversation: ChatConversation;
  isActive: boolean;
  rowRef: (element: HTMLDivElement | null) => void;
  onSelect: () => void;
}
