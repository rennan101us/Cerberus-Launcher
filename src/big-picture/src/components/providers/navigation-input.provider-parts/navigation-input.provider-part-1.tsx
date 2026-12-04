import { type ReactNode } from "react";

export interface NavigationInputProviderProps {
  children: ReactNode;
}

export type NavigationKeyDirection = "up" | "down" | "left" | "right";

export const resolveKeyboardDirection = (
  event: KeyboardEvent
): NavigationKeyDirection | null => {
  const key = event.key.toLowerCase();

  if (event.key === "ArrowUp" || key === "w") return "up";
  if (event.key === "ArrowDown" || key === "s") return "down";
  if (event.key === "ArrowLeft" || key === "a") return "left";
  if (event.key === "ArrowRight" || key === "d") return "right";

  return null;
};

export type HoldManagedButton = "a" | "b" | "x" | "y" | "start" | "select";

export type HoldSession = {
  isPressed: boolean;
  holdTriggered: boolean;
  pressDispatched: boolean;
  timerId: number | null;
  releaseTimerId: number | null;
};

export const PRESS_ON_DOWN_BUTTONS = new Set<HoldManagedButton>(["y"]);

export const HOLD_THRESHOLD_MS = 400;

export function createInitialHoldSessions(): Record<HoldManagedButton, HoldSession> {
  return {
    a: {
      isPressed: false,
      holdTriggered: false,
      pressDispatched: false,
      timerId: null,
      releaseTimerId: null,
    },
    b: {
      isPressed: false,
      holdTriggered: false,
      pressDispatched: false,
      timerId: null,
      releaseTimerId: null,
    },
    x: {
      isPressed: false,
      holdTriggered: false,
      pressDispatched: false,
      timerId: null,
      releaseTimerId: null,
    },
    y: {
      isPressed: false,
      holdTriggered: false,
      pressDispatched: false,
      timerId: null,
      releaseTimerId: null,
    },
    start: {
      isPressed: false,
      holdTriggered: false,
      pressDispatched: false,
      timerId: null,
      releaseTimerId: null,
    },
    select: {
      isPressed: false,
      holdTriggered: false,
      pressDispatched: false,
      timerId: null,
      releaseTimerId: null,
    },
  };
}

export function isEditableElement(element: EventTarget | null) {
  if (!(element instanceof HTMLElement)) {
    return false;
  }

  const tagName = element.tagName.toLowerCase();

  return (
    tagName === "input" ||
    tagName === "textarea" ||
    tagName === "select" ||
    element.isContentEditable
  );
}

export function handleEscapeInEditable(event: KeyboardEvent) {
  if (event.key !== "Escape") return false;
  if (event.defaultPrevented) return true;

  const activeElement = document.activeElement;
  if (!(activeElement instanceof HTMLElement)) return false;
  if (!isEditableElement(activeElement)) return false;

  event.preventDefault();
  activeElement.blur();
  return true;
}

export function shouldIgnoreKeyboardNavigation(event: KeyboardEvent) {
  return (
    isEditableElement(event.target) || isEditableElement(document.activeElement)
  );
}

export function isWindowInputActive() {
  return document.hasFocus() && document.visibilityState === "visible";
}

export function isSystemSwitcherModifierEvent(event: KeyboardEvent) {
  return (
    event.key === "Alt" || event.key === "Meta" || event.altKey || event.metaKey
  );
}
