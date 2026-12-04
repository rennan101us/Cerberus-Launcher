import { motion } from "framer-motion";
import cn from "classnames";
import { type ReactNode, useEffect, useRef } from "react";
import { FocusItem } from "../../focus-item";
import { type FocusOverrides } from "../../../../services";
import { useNavigationIsFocused } from "../../../../stores";

export interface TabsItem<TValue extends string = string> {
  id?: string;
  value: TValue;
  label: ReactNode;
  disabled?: boolean;
  navigationOverrides?: FocusOverrides;
}

export interface TabsProps<TValue extends string = string> {
  items: Array<TabsItem<TValue>>;
  value?: TValue;
  defaultValue?: TValue;
  onValueChange?: (value: TValue) => void;
  itemsFocusable?: boolean;
  globalBumperNavigation?: boolean;
  manageFocusRegion?: boolean;
  selectOnFocus?: boolean;
  ignoreInitialFocusSelection?: boolean;
  animateSegmentedIndicator?: boolean;
  variant?: "default" | "segmented" | "settings";
  beforeTabs?: ReactNode;
  afterTabs?: ReactNode;
  trailingAction?: ReactNode;
  regionId?: string;
  navigationOverrides?: FocusOverrides;
  onRightBumperAtEnd?: () => void;
  ariaLabel?: string;
  className?: string;
}

export interface TabsButtonProps<TValue extends string = string> {
  item: TabsItem<TValue>;
  resolvedId: string;
  navigationOrder: number;
  isSelected: boolean;
  variant: "default" | "segmented" | "settings";
  selectOnFocus: boolean;
  ignoreInitialFocusSelection: boolean;
  navigationOverrides?: FocusOverrides;
  onSelect: (value: TValue) => void;
}

export function FocusableTabsButton<TValue extends string = string>({
  item,
  resolvedId,
  navigationOrder,
  isSelected,
  variant,
  selectOnFocus,
  ignoreInitialFocusSelection,
  navigationOverrides,
  onSelect,
}: Readonly<TabsButtonProps<TValue>>) {
  const isFocused = useNavigationIsFocused(resolvedId);
  const wasFocusedRef = useRef(false);
  const hasHandledInitialFocusRef = useRef(false);

  useEffect(() => {
    const isNewFocus = isFocused && !wasFocusedRef.current;
    const shouldIgnoreSelection =
      selectOnFocus &&
      ignoreInitialFocusSelection &&
      !hasHandledInitialFocusRef.current &&
      isNewFocus &&
      !item.disabled &&
      !isSelected;

    if (
      selectOnFocus &&
      isNewFocus &&
      !item.disabled &&
      !isSelected &&
      !shouldIgnoreSelection
    ) {
      onSelect(item.value);
    }

    wasFocusedRef.current = isFocused;
    hasHandledInitialFocusRef.current = true;
  }, [
    ignoreInitialFocusSelection,
    isFocused,
    isSelected,
    item.disabled,
    item.value,
    onSelect,
    selectOnFocus,
  ]);

  return (
    <FocusItem
      id={resolvedId}
      asChild
      navigationState={item.disabled ? "disabled" : "active"}
      navigationOrder={navigationOrder}
      navigationOverrides={navigationOverrides}
    >
      <button
        id={resolvedId}
        type="button"
        role="tab"
        aria-selected={isSelected}
        disabled={item.disabled}
        className={cn("tabs__tab", {
          "tabs__tab--segmented": variant === "segmented",
          "tabs__tab--settings": variant === "settings",
          "tabs__tab--active": isSelected,
          "tabs__tab--disabled": item.disabled,
        })}
        onClick={() => onSelect(item.value)}
      >
        <span
          className={cn("tabs__tab-label", {
            "tabs__tab-label--segmented": variant === "segmented",
            "tabs__tab-label--settings": variant === "settings",
          })}
        >
          {variant === "settings" ? (
            <span className="tabs__tab-label-text">{item.label}</span>
          ) : (
            item.label
          )}
        </span>
      </button>
    </FocusItem>
  );
}

export interface SettingsTabsButtonProps<TValue extends string = string> {
  item: TabsItem<TValue>;
  isSelected: boolean;
  indicatorLayoutId: string;
  onSelect: (value: TValue) => void;
}

export function SettingsTabsButton<TValue extends string = string>({
  item,
  isSelected,
  indicatorLayoutId,
  onSelect,
}: Readonly<SettingsTabsButtonProps<TValue>>) {
  return (
    <button
      type="button"
      role="tab"
      tabIndex={-1}
      aria-selected={isSelected}
      disabled={item.disabled}
      className={cn("tabs__tab", {
        "tabs__tab--settings": true,
        "tabs__tab--active": isSelected,
        "tabs__tab--disabled": item.disabled,
      })}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => onSelect(item.value)}
    >
      <span className="tabs__tab-label tabs__tab-label--settings">
        <span className="tabs__tab-label-text">{item.label}</span>
      </span>

      {isSelected && (
        <motion.span
          className="tabs__settings-indicator"
          layoutId={indicatorLayoutId}
          transition={{
            type: "spring",
            stiffness: 420,
            damping: 34,
            mass: 0.8,
          }}
        />
      )}
    </button>
  );
}

export function NonFocusableTabsButton<TValue extends string = string>({
  item,
  resolvedId,
  isSelected,
  variant,
  onSelect,
}: Readonly<
  Omit<
    TabsButtonProps<TValue>,
    "navigationOrder" | "selectOnFocus" | "ignoreInitialFocusSelection"
  >
>) {
  return (
    <button
      id={resolvedId}
      type="button"
      role="tab"
      tabIndex={-1}
      aria-selected={isSelected}
      disabled={item.disabled}
      className={cn("tabs__tab", {
        "tabs__tab--segmented": variant === "segmented",
        "tabs__tab--settings": variant === "settings",
        "tabs__tab--active": isSelected,
        "tabs__tab--disabled": item.disabled,
      })}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => onSelect(item.value)}
    >
      <span
        className={cn("tabs__tab-label", {
          "tabs__tab-label--segmented": variant === "segmented",
          "tabs__tab-label--settings": variant === "settings",
        })}
      >
        {variant === "settings" ? (
          <span className="tabs__tab-label-text">{item.label}</span>
        ) : (
          item.label
        )}
      </span>
    </button>
  );
}
