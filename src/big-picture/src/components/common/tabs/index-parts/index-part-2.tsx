import { motion } from "framer-motion";
import cn from "classnames";
import { type CSSProperties, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFocusLayerId, useFocusRegionId } from "../../../context";
import { HorizontalFocusGroup } from "../../horizontal-focus-group";
import { useGamepad } from "../../../../hooks";
import { NavigationAudioService, NavigationService, type FocusOverrides } from "../../../../services";
import { useNavigationStore } from "../../../../stores";
import { GamepadButtonType } from "../../../../types";
import "../styles.scss";
import { SettingsTabsButton, NonFocusableTabsButton, FocusableTabsButton } from "./index-part-1";
import type { TabsProps } from "./index-part-1";

export function Tabs<TValue extends string = string>({
  items,
  value,
  defaultValue,
  onValueChange,
  itemsFocusable = true,
  globalBumperNavigation = false,
  manageFocusRegion = true,
  selectOnFocus = true,
  ignoreInitialFocusSelection = false,
  animateSegmentedIndicator = true,
  variant = "default",
  beforeTabs,
  afterTabs,
  trailingAction,
  regionId,
  navigationOverrides,
  onRightBumperAtEnd,
  ariaLabel = "Tabs",
  className,
}: Readonly<TabsProps<TValue>>) {
  const TAB_SCROLL_EPSILON_PX = 1;
  const generatedId = useId();
  const parentRegionId = useFocusRegionId();
  const layerId = useFocusLayerId();
  const tabsViewportRef = useRef<HTMLDivElement | null>(null);
  const tabListRef = useRef<HTMLDivElement | null>(null);
  const previousSelectedIndexRef = useRef<number | null>(null);
  const [internalValue, setInternalValue] = useState<TValue | undefined>(
    defaultValue ?? items[0]?.value
  );
  const [indicatorStyle, setIndicatorStyle] = useState<{
    x: number;
    width: number;
  } | null>(null);
  const selectedValue = value ?? internalValue;
  const indicatorLayoutId = `tabs-indicator-${generatedId}`;
  const resolvedItems = useMemo(
    () =>
      items.map((item) => ({
        ...item,
        resolvedId:
          item.id ??
          `tabs-item-${generatedId.replaceAll(":", "")}-${item.value}`,
      })),
    [generatedId, items]
  );

  const itemNavigationOverridesById = useMemo(() => {
    const overridesById = new Map<string, FocusOverrides>();
    const focusableItems = resolvedItems.filter((item) => !item.disabled);

    focusableItems.forEach((item, position) => {
      const previousItem = focusableItems[position - 1];
      const nextItem = focusableItems[position + 1];
      const computedOverrides: FocusOverrides = {};

      if (previousItem) {
        computedOverrides.left = {
          type: "item",
          itemId: previousItem.resolvedId,
        };
      }

      if (nextItem) {
        computedOverrides.right = {
          type: "item",
          itemId: nextItem.resolvedId,
        };
      }

      overridesById.set(item.resolvedId, {
        ...computedOverrides,
        ...item.navigationOverrides,
      });
    });

    return overridesById;
  }, [resolvedItems]);

  const selectedItem = useMemo(
    () => resolvedItems.find((item) => item.value === selectedValue),
    [resolvedItems, selectedValue]
  );
  const selectedIndex = useMemo(
    () => resolvedItems.findIndex((item) => item.value === selectedValue),
    [resolvedItems, selectedValue]
  );

  const setTabListElement = useCallback((element: HTMLDivElement | null) => {
    tabListRef.current = element;
    tabsViewportRef.current = element?.parentElement as HTMLDivElement | null;
  }, []);

  const handleSelect = useCallback(
    (nextValue: TValue) => {
      setInternalValue(nextValue);
      onValueChange?.(nextValue);
    },
    [onValueChange]
  );

  const { onButtonPressed, isActiveGamepadEvent } = useGamepad();
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const nodes = useNavigationStore((state) => state.nodes);
  const regions = useNavigationStore((state) => state.regions);

  const findNextEnabledIndex = useCallback(
    (fromIndex: number, direction: 1 | -1): number => {
      let i = fromIndex + direction;

      while (i >= 0 && i < resolvedItems.length && resolvedItems[i]?.disabled) {
        i += direction;
      }

      return i >= 0 && i < resolvedItems.length ? i : -1;
    },
    [resolvedItems]
  );

  const isCurrentFocusInsideTabList = useCallback(() => {
    if (!currentFocusId) return false;

    const tabList = tabListRef.current;

    if (!tabList) return false;

    const focusedElement = document.getElementById(currentFocusId);

    return (
      focusedElement instanceof HTMLElement && tabList.contains(focusedElement)
    );
  }, [currentFocusId]);

  const isRegionWithinParentRegion = useCallback(
    (regionId: string, expectedParentRegionId: string) => {
      let currentRegionId: string | null = regionId;

      while (currentRegionId) {
        if (currentRegionId === expectedParentRegionId) {
          return true;
        }

        currentRegionId =
          regions.find((region) => region.id === currentRegionId)
            ?.parentRegionId ?? null;
      }

      return false;
    },
    [regions]
  );

  const canHandleBumperPress = useCallback(() => {
    if (isCurrentFocusInsideTabList()) {
      return true;
    }

    if (globalBumperNavigation) {
      if (!currentFocusId) {
        return true;
      }

      const focusedNode = nodes.find((node) => node.id === currentFocusId);
      return !focusedNode || focusedNode.layerId === layerId;
    }

    if (itemsFocusable || !currentFocusId || !parentRegionId) {
      return false;
    }

    const focusedNode = nodes.find((node) => node.id === currentFocusId);

    if (focusedNode?.layerId !== layerId) {
      return false;
    }

    return isRegionWithinParentRegion(focusedNode.regionId, parentRegionId);
  }, [
    currentFocusId,
    globalBumperNavigation,
    isCurrentFocusInsideTabList,
    isRegionWithinParentRegion,
    itemsFocusable,
    layerId,
    nodes,
    parentRegionId,
  ]);

  useEffect(() => {
    if (variant === "settings") return;

    const removeLeftBumper = onButtonPressed(
      GamepadButtonType.LEFT_BUMPER,
      (event) => {
        if (!isActiveGamepadEvent(event)) return;
        if (!canHandleBumperPress()) return;

        const currentIndex = resolvedItems.findIndex(
          (item) => item.value === selectedValue
        );

        if (currentIndex <= 0) return;

        const nextIndex = findNextEnabledIndex(currentIndex, -1);

        if (nextIndex === -1) return;

        const nextItem = resolvedItems[nextIndex];

        if (!nextItem || nextItem.value === selectedValue) return;

        handleSelect(nextItem.value);

        if (itemsFocusable && isCurrentFocusInsideTabList()) {
          NavigationService.getInstance().setFocus(nextItem.resolvedId);
        }

        NavigationAudioService.getInstance().play("scroll");
      }
    );

    const removeRightBumper = onButtonPressed(
      GamepadButtonType.RIGHT_BUMPER,
      (event) => {
        if (!isActiveGamepadEvent(event)) return;
        if (!canHandleBumperPress()) return;

        const currentIndex = resolvedItems.findIndex(
          (item) => item.value === selectedValue
        );

        if (currentIndex < 0 || currentIndex >= resolvedItems.length - 1) {
          if (onRightBumperAtEnd) {
            onRightBumperAtEnd();
            NavigationAudioService.getInstance().play("scroll");
          }
          return;
        }

        const nextIndex = findNextEnabledIndex(currentIndex, 1);

        if (nextIndex === -1) return;

        const nextItem = resolvedItems[nextIndex];

        if (!nextItem || nextItem.value === selectedValue) return;

        handleSelect(nextItem.value);

        if (itemsFocusable && isCurrentFocusInsideTabList()) {
          NavigationService.getInstance().setFocus(nextItem.resolvedId);
        }

        NavigationAudioService.getInstance().play("scroll");
      }
    );

    return () => {
      removeLeftBumper();
      removeRightBumper();
    };
  }, [
    canHandleBumperPress,
    findNextEnabledIndex,
    handleSelect,
    isActiveGamepadEvent,
    isCurrentFocusInsideTabList,
    itemsFocusable,
    onButtonPressed,
    resolvedItems,
    selectedValue,
    variant,
  ]);

  const updateIndicator = useCallback(() => {
    if (!selectedItem || variant === "settings") {
      setIndicatorStyle(null);
      return;
    }

    const tabList = tabListRef.current;

    if (!tabList) return;

    const activeTab = document.getElementById(selectedItem.resolvedId);

    if (!(activeTab instanceof HTMLElement) || !tabList.contains(activeTab)) {
      return;
    }

    setIndicatorStyle({
      x: activeTab.offsetLeft,
      width: activeTab.offsetWidth,
    });
  }, [selectedItem, variant]);

  const scrollSelectedTabIntoView = useCallback(
    (restoreLayout = false) => {
      if (!selectedItem || variant === "segmented" || selectedIndex === -1) {
        return;
      }

      const viewport = tabsViewportRef.current;
      const tabList = tabListRef.current;

      if (!viewport || !tabList) return;

      const tabElements = resolvedItems
        .map((item) => document.getElementById(item.resolvedId))
        .filter(
          (element): element is HTMLElement => element instanceof HTMLElement
        );

      const activeTab = tabElements[selectedIndex];

      if (!activeTab || !tabList.contains(activeTab)) return;

      const viewportRect = viewport.getBoundingClientRect();
      const tabRects = tabElements.map((element) =>
        element.getBoundingClientRect()
      );
      const visibleIndexes = tabRects.reduce<number[]>(
        (indexes, rect, index) => {
          if (
            rect.right - TAB_SCROLL_EPSILON_PX > viewportRect.left &&
            rect.left + TAB_SCROLL_EPSILON_PX < viewportRect.right
          ) {
            indexes.push(index);
          }

          return indexes;
        },
        []
      );

      if (visibleIndexes.length === 0) return;

      const firstVisibleIndex = visibleIndexes[0];
      const visibleCount = Math.max(
        1,
        Math.min(visibleIndexes.length, tabRects.length - firstVisibleIndex)
      );
      const rightTriggerPosition = Math.max(1, Math.ceil(visibleCount / 2));
      const leftTriggerPosition = Math.min(
        visibleCount,
        Math.floor(visibleCount / 2) + 1
      );
      const visiblePositionOneBased = selectedIndex - firstVisibleIndex + 1;
      const selectedRect = tabRects[selectedIndex];
      const isClippedOnLeft =
        selectedRect.left + TAB_SCROLL_EPSILON_PX < viewportRect.left;
      const isClippedOnRight =
        selectedRect.right - TAB_SCROLL_EPSILON_PX > viewportRect.right;
      const previousSelectedIndex = previousSelectedIndexRef.current;
      const didNotChange =
        previousSelectedIndex == null ||
        previousSelectedIndex === selectedIndex;
      const isOutOfBounds =
        visiblePositionOneBased < 1 || visiblePositionOneBased > visibleCount;
      const isMovingRight =
        previousSelectedIndex != null && selectedIndex > previousSelectedIndex;
      const shouldScroll =
        restoreLayout ||
        didNotChange ||
        isOutOfBounds ||
        (isMovingRight && visiblePositionOneBased > rightTriggerPosition) ||
        (!isMovingRight && visiblePositionOneBased < leftTriggerPosition) ||
        isClippedOnLeft ||
        isClippedOnRight;

      if (!shouldScroll) {
        previousSelectedIndexRef.current = selectedIndex;
        return;
      }

      const centeredLeft =
        activeTab.offsetLeft +
        activeTab.offsetWidth / 2 -
        viewport.clientWidth / 2;
      const maxLeft = Math.max(0, tabList.scrollWidth - viewport.clientWidth);

      viewport.scrollTo({
        left: Math.min(Math.max(0, centeredLeft), maxLeft),
        behavior: "smooth",
      });

      previousSelectedIndexRef.current = selectedIndex;
    },
    [resolvedItems, selectedIndex, selectedItem, variant]
  );

  useLayoutEffect(() => {
    updateIndicator();
    scrollSelectedTabIntoView(true);
  }, [scrollSelectedTabIntoView, updateIndicator]);

  useEffect(() => {
    const viewport = tabsViewportRef.current;
    const tabList = tabListRef.current;

    if (!viewport || !tabList || typeof ResizeObserver === "undefined") return;

    const activeTab = selectedItem
      ? document.getElementById(selectedItem.resolvedId)
      : null;
    const resizeObserver = new ResizeObserver(() => {
      updateIndicator();
      scrollSelectedTabIntoView(true);
    });

    resizeObserver.observe(viewport);
    resizeObserver.observe(tabList);

    if (activeTab instanceof HTMLElement) {
      resizeObserver.observe(activeTab);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [scrollSelectedTabIntoView, selectedItem, updateIndicator, variant]);

  useEffect(() => {
    previousSelectedIndexRef.current = null;
  }, [resolvedItems]);

  if (items.length === 0) {
    return null;
  }

  const tabsListClassName = cn("tabs__list", {
    "tabs__list--segmented": variant === "segmented",
  });
  const tabsListStyle = {
    gap: "calc(var(--spacing-unit) * 12)",
    alignItems: "flex-start",
    flexWrap: "nowrap",
  } satisfies CSSProperties;

  return (
    <div
      className={cn("tabs", className, {
        "tabs--segmented": variant === "segmented",
        "tabs--settings": variant === "settings",
      })}
    >
      <div className="tabs__content">
        {variant === "settings" ? (
          <div
            ref={tabsViewportRef}
            className={cn("tabs__list", {
              "tabs__list--segmented": false,
            })}
            style={{
              gap: "calc(var(--spacing-unit) * 12)",
              alignItems: "flex-start",
              flexWrap: "nowrap",
            }}
          >
            <div
              ref={setTabListElement}
              role="tablist"
              aria-label={ariaLabel}
              className="tabs__tablist"
            >
              {beforeTabs && (
                <div className="tabs__before-tabs">{beforeTabs}</div>
              )}

              {resolvedItems.map((item) => {
                const isSelected = selectedItem?.value === item.value;

                return (
                  <SettingsTabsButton
                    key={item.value}
                    item={item}
                    isSelected={isSelected}
                    indicatorLayoutId={indicatorLayoutId}
                    onSelect={handleSelect}
                  />
                );
              })}

              {afterTabs && <div className="tabs__after-tabs">{afterTabs}</div>}
            </div>
          </div>
        ) : (
          (() => {
            const tabList = (
              <div
                ref={setTabListElement}
                role="tablist"
                aria-label={ariaLabel}
                className={cn("tabs__tablist", {
                  "tabs__tablist--segmented": variant === "segmented",
                  "tabs__tablist--default": variant === "default",
                })}
              >
                {variant === "segmented" &&
                  indicatorStyle &&
                  (animateSegmentedIndicator ? (
                    <motion.span
                      className="tabs__segmented-indicator"
                      initial={false}
                      animate={{
                        x: indicatorStyle.x,
                        width: indicatorStyle.width,
                      }}
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 34,
                        mass: 0.8,
                      }}
                    />
                  ) : (
                    <span
                      className="tabs__segmented-indicator"
                      style={{
                        transform: `translateX(${indicatorStyle.x}px)`,
                        width: indicatorStyle.width,
                      }}
                    />
                  ))}

                {variant === "default" && indicatorStyle && (
                  <motion.span
                    className="tabs__indicator"
                    initial={false}
                    animate={{
                      x: indicatorStyle.x,
                      width: indicatorStyle.width,
                    }}
                    transition={{
                      type: "spring",
                      stiffness: 420,
                      damping: 34,
                      mass: 0.8,
                    }}
                  />
                )}

                {beforeTabs && (
                  <div className="tabs__before-tabs">{beforeTabs}</div>
                )}

                {resolvedItems.map((item, index) => {
                  const isSelected = selectedItem?.value === item.value;

                  if (!itemsFocusable) {
                    return (
                      <NonFocusableTabsButton
                        key={item.value}
                        item={item}
                        resolvedId={item.resolvedId}
                        isSelected={isSelected}
                        variant={variant}
                        onSelect={handleSelect}
                      />
                    );
                  }

                  return (
                    <FocusableTabsButton
                      key={item.value}
                      item={item}
                      resolvedId={item.resolvedId}
                      navigationOrder={index}
                      isSelected={isSelected}
                      variant={variant}
                      selectOnFocus={selectOnFocus}
                      ignoreInitialFocusSelection={ignoreInitialFocusSelection}
                      navigationOverrides={itemNavigationOverridesById.get(
                        item.resolvedId
                      )}
                      onSelect={handleSelect}
                    />
                  );
                })}

                {afterTabs && (
                  <div className="tabs__after-tabs">{afterTabs}</div>
                )}
              </div>
            );

            if (!manageFocusRegion) {
              return (
                <div
                  ref={tabsViewportRef}
                  className={tabsListClassName}
                  style={tabsListStyle}
                >
                  {tabList}
                </div>
              );
            }

            return (
              <HorizontalFocusGroup
                regionId={regionId}
                navigationOverrides={navigationOverrides}
                autoScrollMode="region"
                className={tabsListClassName}
                style={tabsListStyle}
              >
                {tabList}
              </HorizontalFocusGroup>
            );
          })()
        )}

        {trailingAction && (
          <div className="tabs__trailing-action">{trailingAction}</div>
        )}
      </div>

      {variant === "default" && (
        <div className="tabs__divider" aria-hidden="true" />
      )}
    </div>
  );
}
