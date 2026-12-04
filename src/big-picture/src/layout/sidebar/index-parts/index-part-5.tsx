import { type FocusEvent, forwardRef } from "react";
import type { LibraryGame } from "@types";

export const SidebarContainer = forwardRef<
  HTMLDivElement,
  Readonly<{
    children: React.ReactNode;
    forcedOpen?: boolean;
    onFocusWithinChange?: (hasFocusWithin: boolean) => void;
    onHoverChange?: (isHovered: boolean) => void;
  }>
>(function SidebarContainer(
  { children, forcedOpen = false, onFocusWithinChange, onHoverChange },
  ref
) {
  const handleMouseEnter = () => {
    onHoverChange?.(true);
  };

  const handleMouseLeave = () => {
    onHoverChange?.(false);

    const activeElement = document.activeElement;

    if (!(activeElement instanceof HTMLElement)) return;
    if (!activeElement.closest(".sidebar-container")) return;
    if (activeElement.dataset.sidebarLibrarySearch === "true") return;

    activeElement.blur();
  };

  const handleFocusCapture = () => {
    onFocusWithinChange?.(true);
  };

  const handleBlurCapture = (event: FocusEvent<HTMLDivElement>) => {
    const nextFocusedElement = event.relatedTarget;

    if (
      nextFocusedElement instanceof Node &&
      event.currentTarget.contains(nextFocusedElement)
    ) {
      return;
    }

    onFocusWithinChange?.(false);
  };

  return (
    <div // NOSONAR
      ref={ref}
      className={`sidebar-container${forcedOpen ? " sidebar-container--open" : ""}`}
      onBlurCapture={handleBlurCapture}
      onFocusCapture={handleFocusCapture}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {children}
    </div>
  );
});

export interface SidebarGameContextMenuState {
  game: LibraryGame | null;
  visible: boolean;
  position: { x: number; y: number };
  restoreFocusId: string | null;
}

export const SIDEBAR_MENU_DEFAULT_POSITION = { x: 0, y: 0 };
