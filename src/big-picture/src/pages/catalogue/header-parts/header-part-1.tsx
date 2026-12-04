import type { BigPictureCatalogueTab } from "../catalogue";
import { type CatalogueData, FilterType, type SearchGamesFormValues } from "../use-catalogue-data";

export interface HeaderProps {
  values: SearchGamesFormValues;
  updateSearchParams: (newValues: Partial<SearchGamesFormValues>) => void;
  catalogueData: CatalogueData;
  onOpenFilters: () => void;
  activePlatformTab?: BigPictureCatalogueTab;
  onPlatformTabChange?: (tab: BigPictureCatalogueTab) => void;
  hasActivePcPortSource?: boolean;
  cardOrientation?: "horizontal" | "vertical";
  onToggleCardOrientation?: () => void;
}

export interface FilterItem {
  type: FilterType;
  value: string | number;
  label: string;
}

export interface HeaderFilterMeasurements {
  containerWidth: number;
  gap: number;
  chipWidths: Record<string, number>;
  hiddenChipWidths: Record<number, number>;
  clearAllWidth: number;
}

export const MAX_VISIBLE_FILTER_ROWS = 2;

export const EMPTY_FILTER_MEASUREMENTS: HeaderFilterMeasurements = {
  containerWidth: 0,
  gap: 0,
  chipWidths: {},
  hiddenChipWidths: {},
  clearAllWidth: 0,
};

export function getFilterItemKey({ type, value }: FilterItem) {
  return `${type}:${value}`;
}

export function areNumberMapsEqual(
  current: Record<string | number, number>,
  next: Record<string | number, number>
) {
  const currentKeys = Object.keys(current);
  const nextKeys = Object.keys(next);

  if (currentKeys.length !== nextKeys.length) return false;

  return currentKeys.every((key) => current[key] === next[key]);
}

export function areFilterMeasurementsEqual(
  current: HeaderFilterMeasurements,
  next: HeaderFilterMeasurements
) {
  return (
    current.containerWidth === next.containerWidth &&
    current.gap === next.gap &&
    current.clearAllWidth === next.clearAllWidth &&
    areNumberMapsEqual(current.chipWidths, next.chipWidths) &&
    areNumberMapsEqual(current.hiddenChipWidths, next.hiddenChipWidths)
  );
}

export function fitsWithinRows(
  itemWidths: number[],
  containerWidth: number,
  gap: number,
  maxRows: number
) {
  if (!itemWidths.length) return true;

  let rowCount = 1;
  let currentRowWidth = 0;

  for (const itemWidth of itemWidths) {
    if (currentRowWidth === 0) {
      currentRowWidth = itemWidth;
      continue;
    }

    if (currentRowWidth + gap + itemWidth <= containerWidth) {
      currentRowWidth += gap + itemWidth;
      continue;
    }

    rowCount += 1;
    currentRowWidth = itemWidth;

    if (rowCount > maxRows) {
      return false;
    }
  }

  return true;
}

export function getVisibleFilterLayout(
  activeFilters: FilterItem[],
  measurements: HeaderFilterMeasurements
) {
  if (!activeFilters.length) {
    return { visibleCount: 0, hiddenCount: 0 };
  }

  if (measurements.containerWidth <= 0 || measurements.clearAllWidth <= 0) {
    return { visibleCount: 0, hiddenCount: activeFilters.length };
  }

  const chipWidths = activeFilters.map(
    (filter) => measurements.chipWidths[getFilterItemKey(filter)] ?? 0
  );

  if (
    chipWidths.some((width) => width <= 0) ||
    Object.keys(measurements.hiddenChipWidths).length < activeFilters.length
  ) {
    return { visibleCount: 0, hiddenCount: activeFilters.length };
  }

  for (
    let visibleCount = activeFilters.length;
    visibleCount >= 0;
    visibleCount -= 1
  ) {
    const hiddenCount = activeFilters.length - visibleCount;
    const itemWidths = chipWidths.slice(0, visibleCount);

    if (hiddenCount > 0) {
      const hiddenChipWidth = measurements.hiddenChipWidths[hiddenCount];

      if (!hiddenChipWidth) {
        return { visibleCount: 0, hiddenCount: activeFilters.length };
      }

      itemWidths.push(hiddenChipWidth);
    }

    itemWidths.push(measurements.clearAllWidth);

    if (
      fitsWithinRows(
        itemWidths,
        measurements.containerWidth,
        measurements.gap,
        MAX_VISIBLE_FILTER_ROWS
      )
    ) {
      return { visibleCount, hiddenCount };
    }
  }

  return { visibleCount: 0, hiddenCount: activeFilters.length };
}
