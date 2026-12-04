import type { FocusAutoScrollMode, FocusNode, FocusRegion } from "../../services";
import { getContainerRect, getSafeMargin, getRectCenter, getKeepVisibleTarget, clamp, getScrollContainer, groupItemsIntoRows, toRowRect } from "./focus-auto-scroll-part-1.js";
import type { ResolvedScrollTarget, RowItem, ScrollBehaviorMode } from "./focus-auto-scroll-part-1.js";

export function getPreferCenterTarget(rect: DOMRect, container: HTMLElement) {
  const containerRect = getContainerRect(container);
  const safeMargin = getSafeMargin(containerRect);
  const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
  const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);

  const currentRectHeight = rect.height;
  const availableHeight = Math.max(0, containerRect.height - safeMargin.y * 2);
  const currentCenter = getRectCenter(rect);
  const containerCenter = getRectCenter(containerRect);

  const top =
    currentRectHeight >= availableHeight
      ? container.scrollTop + (rect.top - containerRect.top) - safeMargin.y
      : container.scrollTop + (currentCenter.y - containerCenter.y);

  const horizontalTarget = getKeepVisibleTarget(rect, container);

  return {
    left: clamp(horizontalTarget.left, 0, maxLeft),
    top: clamp(top, 0, maxTop),
  };
}

export function getRegionMap(regions: FocusRegion[]) {
  return new Map(regions.map((region) => [region.id, region]));
}

export function resolveRegionAutoScrollMode(
  region: FocusRegion,
  parentRegion: FocusRegion | null
): FocusAutoScrollMode {
  if (region.autoScrollMode && region.autoScrollMode !== "auto") {
    return region.autoScrollMode;
  }

  if (region.orientation === "grid") {
    return "row";
  }

  if (
    region.orientation === "horizontal" &&
    parentRegion?.orientation === "vertical"
  ) {
    return "region";
  }

  return "item";
}

export function resolveRegionAnchor(region: FocusRegion): HTMLElement | null {
  const explicitAnchor = region.getScrollAnchor?.() ?? null;

  if (explicitAnchor) return explicitAnchor;

  return region.getElement?.() ?? null;
}

export function resolveRowTarget(
  node: FocusNode,
  region: FocusRegion,
  nodes: FocusNode[]
): ResolvedScrollTarget | null {
  const currentElement = node.getElement?.() ?? null;

  if (!currentElement) return null;

  const container = getScrollContainer(currentElement);
  const rowItems = nodes
    .filter(
      (candidate) =>
        candidate.regionId === region.id &&
        candidate.navigationState === "active"
    )
    .map((candidate) => {
      const element = candidate.getElement?.() ?? null;
      const rect = element?.getBoundingClientRect() ?? null;

      if (!element || !rect) return null;

      return {
        id: candidate.id,
        rect,
      };
    })
    .filter((item): item is RowItem => item !== null);

  if (rowItems.length === 0) return null;

  const rows = groupItemsIntoRows(rowItems);
  const currentRowIndex = rows.findIndex((row) =>
    row.some((item) => item.id === node.id)
  );

  if (currentRowIndex === -1) return null;

  return {
    container,
    rect: toRowRect(rows[currentRowIndex]),
    key: `row:${region.id}:${currentRowIndex}`,
  };
}

export function resolveScrollTarget(options: {
  node: FocusNode;
  nodes: FocusNode[];
  regions: FocusRegion[];
}): ResolvedScrollTarget | null {
  const regionMap = getRegionMap(options.regions);
  const currentRegion = regionMap.get(options.node.regionId) ?? null;

  if (!currentRegion) return null;

  const parentRegion = currentRegion.parentRegionId
    ? (regionMap.get(currentRegion.parentRegionId) ?? null)
    : null;

  const autoScrollMode = resolveRegionAutoScrollMode(
    currentRegion,
    parentRegion
  );

  if (autoScrollMode === "row") {
    const rowTarget = resolveRowTarget(
      options.node,
      currentRegion,
      options.nodes
    );

    if (rowTarget) return rowTarget;
  }

  if (autoScrollMode === "region") {
    const anchor = resolveRegionAnchor(currentRegion);

    if (anchor) {
      return {
        container: getScrollContainer(anchor),
        rect: anchor.getBoundingClientRect(),
        key: `region:${currentRegion.id}`,
      };
    }
  }

  const element = options.node.getElement?.() ?? null;

  if (!element) return null;

  const container = getScrollContainer(element);
  const isNonOverflowingHorizontalRegion =
    currentRegion.orientation === "horizontal" &&
    container.scrollWidth <= container.clientWidth;

  return {
    container,
    rect: element.getBoundingClientRect(),
    key: isNonOverflowingHorizontalRegion
      ? `region:${currentRegion.id}`
      : `item:${options.node.id}`,
  };
}

export function resolveAncestorScrollTarget(
  target: ResolvedScrollTarget,
  node: FocusNode,
  regions: FocusRegion[]
): ResolvedScrollTarget | null {
  const region = getRegionMap(regions).get(node.regionId) ?? null;

  if (!region) return null;

  const anchor = resolveRegionAnchor(region);

  if (!anchor) return null;

  const container = getScrollContainer(anchor);

  if (container === target.container) return null;

  return {
    container,
    rect: anchor.getBoundingClientRect(),
    key: `region-ancestor:${region.id}`,
  };
}

export function getScrollBehaviorMode(
  currentTarget: ResolvedScrollTarget,
  previousTarget: ResolvedScrollTarget | null
): ScrollBehaviorMode {
  if (!previousTarget) return "prefer-center";
  if (currentTarget.container !== previousTarget.container)
    return "prefer-center";
  if (currentTarget.key !== previousTarget.key) return "prefer-center";
  return "keep-visible";
}
