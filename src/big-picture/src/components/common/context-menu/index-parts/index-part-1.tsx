import { type ReactNode } from "react";

export const CONTEXT_MENU_VIEWPORT_PADDING = 16;

export const SCROLL_LOCK_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  restoreFocusOnClose?: boolean;
  onSelect?: () => Promise<void> | void;
}

export interface ContextMenuProps {
  items: ContextMenuItem[];
  visible: boolean;
  position: { x: number; y: number };
  onClose: () => void;
  restoreFocusId?: string | null;
  className?: string;
  /** Localized label for the menu landmark (screen readers). */
  ariaLabel?: string;
}
