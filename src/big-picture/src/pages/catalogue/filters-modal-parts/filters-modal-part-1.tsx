import { type ListRef } from "rc-virtual-list";
import { type MutableRefObject, type RefObject } from "react";
import { type CatalogueFilterListAlignment, type CatalogueFilterListItem } from "../filter-list";
import { type CatalogueData, FilterType, type SearchGamesFormValues } from "../use-catalogue-data";

export const CATALOGUE_FILTERS_MODAL_FOCUS_PREFIX = "catalogue-filters-modal";

export const CATALOGUE_FILTERS_MODAL_SELECTED_FOCUS_PREFIX =
  "catalogue-filters-modal-selected";

export const CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT = 56;

export const CATALOGUE_FILTERS_MODAL_FALLBACK_VISIBLE_ITEMS = 8;

export const CATALOGUE_FILTERS_MODAL_SCROLL_DURATION_MS = 180;

export const CATALOGUE_FILTERS_MODAL_FADE_SWAP_DELAY_MS = 140;

export function getCatalogueFiltersModalInputFocusId(filterType: FilterType) {
  return `${CATALOGUE_FILTERS_MODAL_FOCUS_PREFIX}:input:${filterType}`;
}

export function getInitialCatalogueFiltersModalMainFocusIds() {
  return Object.values(FilterType).reduce<Record<FilterType, string>>(
    (focusIds, filterType) => {
      focusIds[filterType] = getCatalogueFiltersModalInputFocusId(filterType);
      return focusIds;
    },
    {} as Record<FilterType, string>
  );
}

export function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3);
}

export function animateCatalogueFiltersModalScroll(
  listRef: RefObject<ListRef | null>,
  animationFrameRef: MutableRefObject<number | null>,
  targetTop: number
) {
  if (animationFrameRef.current !== null) {
    globalThis.cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = null;
  }

  const list = listRef.current;

  if (!list) return;

  const startTop = list.getScrollInfo().y;
  const distanceTop = targetTop - startTop;

  if (distanceTop === 0) return;

  const startTime = performance.now();

  const step = (now: number) => {
    const elapsed = now - startTime;
    const progress = Math.min(
      Math.max(elapsed / CATALOGUE_FILTERS_MODAL_SCROLL_DURATION_MS, 0),
      1
    );
    const easedProgress = easeOutCubic(progress);

    listRef.current?.scrollTo({
      top: startTop + distanceTop * easedProgress,
    });

    if (progress < 1) {
      animationFrameRef.current = globalThis.requestAnimationFrame(step);
      return;
    }

    listRef.current?.scrollTo({ top: targetTop });
    animationFrameRef.current = null;
  };

  animationFrameRef.current = globalThis.requestAnimationFrame(step);
}

export interface CatalogueFiltersModalProps {
  visible: boolean;
  catalogueData: CatalogueData;
  filterTypes: FilterType[];
  values: SearchGamesFormValues;
  updateSearchParams: (newValues: Partial<SearchGamesFormValues>) => void;
  onClose: () => void;
}

export interface CatalogueFiltersModalListProps {
  items: CatalogueFilterListItem[];
  name: FilterType;
  color: string;
  values: SearchGamesFormValues;
  updateSearchParams: (newValues: Partial<SearchGamesFormValues>) => void;
}

export interface CatalogueFiltersModalListHandle {
  focusItem: (
    index: number,
    alignment?: CatalogueFilterListAlignment
  ) => boolean;
  focusItemCentered: (index: number) => boolean;
}

export interface SelectedCatalogueFilterItem extends CatalogueFilterListItem {
  filterType: FilterType;
  color: string;
}
