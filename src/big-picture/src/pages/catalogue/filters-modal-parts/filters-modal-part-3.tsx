import List, { type ListRef } from "rc-virtual-list";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type UIEvent } from "react";
import { Typography } from "../../../components";
import { useNavigationActions } from "../../../hooks";
import { CatalogueFilterCheckbox } from "../filter-checkbox";
import { CATALOGUE_FILTERS_MODAL_FALLBACK_VISIBLE_ITEMS, CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT, animateCatalogueFiltersModalScroll, CATALOGUE_FILTERS_MODAL_FOCUS_PREFIX } from "./filters-modal-part-1";
import type { CatalogueFiltersModalListHandle, CatalogueFiltersModalListProps } from "./filters-modal-part-1";

export const CatalogueFiltersModalList = forwardRef<
  CatalogueFiltersModalListHandle,
  Readonly<CatalogueFiltersModalListProps>
>(function CatalogueFiltersModalList(
  { items, name, color, values, updateSearchParams },
  ref
) {
  const listRef = useRef<ListRef>(null);
  const pendingFocusIdRef = useRef<string | null>(null);
  const pendingFrameIdRef = useRef<number | null>(null);
  const scrollAnimationFrameRef = useRef<number | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const [isScrolledToBottom, setIsScrolledToBottom] = useState(true);
  const { setFocus } = useNavigationActions();
  const selected = (values[name] ?? []) as Array<string | number>;
  const visibleItemCount =
    viewportHeight === null
      ? CATALOGUE_FILTERS_MODAL_FALLBACK_VISIBLE_ITEMS
      : Math.max(
          1,
          Math.floor(viewportHeight / CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT)
        );
  const visibleItemsHeight =
    CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT *
    Math.min(items.length, visibleItemCount);
  const height =
    viewportHeight === null
      ? visibleItemsHeight
      : items.length > visibleItemCount
        ? viewportHeight
        : visibleItemsHeight;
  const maxScrollTop = Math.max(
    0,
    items.length * CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT - height
  );

  const updateIsScrolledToBottom = useCallback(
    (scrollTop = listRef.current?.getScrollInfo().y ?? 0) => {
      const nextIsScrolledToBottom = scrollTop >= maxScrollTop - 1;

      setIsScrolledToBottom((currentIsScrolledToBottom) =>
        currentIsScrolledToBottom === nextIsScrolledToBottom
          ? currentIsScrolledToBottom
          : nextIsScrolledToBottom
      );
    },
    [maxScrollTop]
  );

  const handleScroll = useCallback(
    (event: UIEvent<HTMLElement>) => {
      updateIsScrolledToBottom(event.currentTarget.scrollTop);
    },
    [updateIsScrolledToBottom]
  );

  const resolvePendingFocus = useCallback(() => {
    const pendingFocusId = pendingFocusIdRef.current;

    if (!pendingFocusId) return;

    if (pendingFrameIdRef.current !== null) {
      globalThis.cancelAnimationFrame(pendingFrameIdRef.current);
    }

    pendingFrameIdRef.current = globalThis.requestAnimationFrame(() => {
      pendingFrameIdRef.current = null;

      if (
        pendingFocusIdRef.current === pendingFocusId &&
        setFocus(pendingFocusId)
      ) {
        pendingFocusIdRef.current = null;
      }
    });
  }, [setFocus]);

  const focusItemAtIndex = useCallback(
    (index: number, scroll: () => void) => {
      const item = items[index];

      if (!item) return false;

      pendingFocusIdRef.current = item.focusId;
      scroll();

      if (setFocus(item.focusId)) {
        pendingFocusIdRef.current = null;
        return true;
      }

      resolvePendingFocus();
      return true;
    },
    [items, resolvePendingFocus, setFocus]
  );

  useImperativeHandle(
    ref,
    () => ({
      focusItem: (index, alignment = "auto") => {
        return focusItemAtIndex(index, () => {
          listRef.current?.scrollTo({ index, align: alignment });
        });
      },
      focusItemCentered: (index) => {
        return focusItemAtIndex(index, () => {
          const maxTop = Math.max(
            0,
            items.length * CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT - height
          );
          const targetTop =
            index * CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT -
            (height - CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT) / 2;
          const clampedTargetTop = Math.min(Math.max(targetTop, 0), maxTop);

          animateCatalogueFiltersModalScroll(
            listRef,
            scrollAnimationFrameRef,
            clampedTargetTop
          );
          updateIsScrolledToBottom(clampedTargetTop);
        });
      },
    }),
    [focusItemAtIndex, height, items.length, updateIsScrolledToBottom]
  );

  useEffect(() => {
    updateIsScrolledToBottom();
  }, [updateIsScrolledToBottom]);

  useEffect(() => {
    const pendingFocusId = pendingFocusIdRef.current;

    if (
      pendingFocusId &&
      !items.some((item) => item.focusId === pendingFocusId)
    ) {
      pendingFocusIdRef.current = null;
    }
  }, [items]);

  useEffect(() => {
    return () => {
      if (pendingFrameIdRef.current !== null) {
        globalThis.cancelAnimationFrame(pendingFrameIdRef.current);
      }

      if (scrollAnimationFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(scrollAnimationFrameRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;

    if (!viewport) return;

    const updateViewportHeight = () => {
      const nextHeight = viewport.clientHeight;
      setViewportHeight((currentHeight) =>
        currentHeight === nextHeight ? currentHeight : nextHeight
      );
    };

    updateViewportHeight();

    const resizeObserver = new ResizeObserver(updateViewportHeight);
    resizeObserver.observe(viewport);

    return () => resizeObserver.disconnect();
  }, []);

  const handleChange = (value: string | number, checked: boolean) => {
    updateSearchParams({
      [name]: checked
        ? [...selected, value]
        : selected.filter((item) => item !== value),
    });
  };

  if (items.length === 0) {
    return (
      <div
        ref={viewportRef}
        className="catalogue-filters-modal__list-viewport"
        data-at-bottom="true"
      >
        <div className="catalogue-filters-modal__empty">
          <Typography variant="label">No results found</Typography>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={viewportRef}
      className="catalogue-filters-modal__list-viewport"
      data-at-bottom={isScrolledToBottom || undefined}
    >
      {height > 0 ? (
        <List
          ref={listRef}
          className="catalogue-filters-modal__list"
          data={items}
          height={height}
          itemHeight={CATALOGUE_FILTERS_MODAL_ITEM_HEIGHT}
          itemKey={(item) => item.focusId}
          onScroll={handleScroll}
          onVisibleChange={resolvePendingFocus}
        >
          {(item) => (
            <div className="catalogue-filters-modal__list-item">
              <CatalogueFilterCheckbox
                id={`${CATALOGUE_FILTERS_MODAL_FOCUS_PREFIX}-${name}-${item.label}`}
                focusId={item.focusId}
                label={item.label}
                color={color}
                checked={selected.includes(item.value)}
                onChange={(checked) => handleChange(item.value, checked)}
              />
            </div>
          )}
        </List>
      ) : null}
    </div>
  );
});
