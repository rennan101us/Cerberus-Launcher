import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { useNavigationIsFocused } from "../../../../stores";
import { FocusItem } from "../../focus-item";

export interface SidebarModalTab<TabId extends string = string> {
  id: TabId;
  label: ReactNode;
  content: ReactNode;
  disabled?: boolean;
}

export interface SidebarModalProps<TabId extends string = string> {
  visible: boolean;
  onClose: () => void;
  title: ReactNode;
  tabs: SidebarModalTab<TabId>[];
  activeTabId?: TabId;
  defaultActiveTabId?: TabId;
  onActiveTabChange?: (tabId: TabId) => void;
  contentEntryFocusId?: string;
  className?: string;
  ariaLabel?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  closeOnB?: boolean;
  coverImage?: string;
}

export function normalizeIdSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}

export function getFirstEnabledTab<TabId extends string>(
  tabs: SidebarModalTab<TabId>[]
) {
  return tabs.find((tab) => !tab.disabled) ?? tabs[0] ?? null;
}

export interface ActiveTabMetrics {
  top: number;
  height: number;
}

export function SidebarModalTabButton<TabId extends string = string>({
  tab,
  focusId,
  isActive,
  onActivate,
  registerElement,
}: Readonly<{
  tab: SidebarModalTab<TabId>;
  focusId: string;
  isActive: boolean;
  onActivate: (tabId: TabId) => void;
  registerElement: (tabId: TabId, element: HTMLButtonElement | null) => void;
}>) {
  const isFocused = useNavigationIsFocused(focusId);
  const wasFocusedRef = useRef(false);
  const setElement = useCallback(
    (element: HTMLButtonElement | null) => registerElement(tab.id, element),
    [registerElement, tab.id]
  );

  useEffect(() => {
    const gainedFocus = isFocused && !wasFocusedRef.current;

    if (gainedFocus && !tab.disabled && !isActive) {
      onActivate(tab.id);
    }

    wasFocusedRef.current = isFocused;
  }, [isActive, isFocused, onActivate, tab.disabled, tab.id]);

  return (
    <FocusItem
      id={focusId}
      navigationState={tab.disabled ? "disabled" : "active"}
      actions={{ primary: () => onActivate(tab.id) }}
      asChild
    >
      <button
        type="button"
        ref={setElement}
        className="sidebar-modal__tab"
        data-active={isActive || undefined}
        disabled={tab.disabled}
        onClick={() => onActivate(tab.id)}
      >
        <span className="sidebar-modal__tab-label">{tab.label}</span>
      </button>
    </FocusItem>
  );
}
