import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type UIEvent } from "react";
import { FocusItem, Input, SidebarModal, Typography } from "../../../components";
import { useNavigationActions, useNavigationScreenActions } from "../../../hooks";
import { useNavigationStore } from "../../../stores";
import { type CatalogueFilterListItem, getCatalogueFilterListItems } from "../filter-list";
import { CatalogueFilterCheckbox } from "../filter-checkbox";
import { FilterType, type SearchGamesFormValues } from "../use-catalogue-data";
import { getInitialCatalogueFiltersModalMainFocusIds, CATALOGUE_FILTERS_MODAL_FADE_SWAP_DELAY_MS, CATALOGUE_FILTERS_MODAL_FOCUS_PREFIX, CATALOGUE_FILTERS_MODAL_SELECTED_FOCUS_PREFIX, getCatalogueFiltersModalInputFocusId } from "./filters-modal-part-1";
import { useCatalogueFiltersModalNavigation } from "./filters-modal-part-2";
import { CatalogueFiltersModalList } from "./filters-modal-part-3";
import type { CatalogueFiltersModalProps, CatalogueFiltersModalListHandle, SelectedCatalogueFilterItem } from "./filters-modal-part-1";

export function CatalogueFiltersModal({
  visible,
  catalogueData,
  filterTypes,
  values,
  updateSearchParams,
  onClose,
}: Readonly<CatalogueFiltersModalProps>) {
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const { setFocus } = useNavigationActions();
  const [activeFilterType, setActiveFilterType] = useState<FilterType>(
    FilterType.Genres
  );
  const [displayedFilterType, setDisplayedFilterType] =
    useState<FilterType>(activeFilterType);
  const [isMainFading, setIsMainFading] = useState(false);
  const [filtersSearchTerms, setFiltersSearchTerms] = useState<
    Record<FilterType, string>
  >({
    [FilterType.Platforms]: "",
    [FilterType.Genres]: "",
    [FilterType.Tags]: "",
    [FilterType.Developers]: "",
    [FilterType.Publishers]: "",
    [FilterType.DownloadSourceFingerprints]: "",
  });
  const filterListRefs = useRef<
    Partial<Record<FilterType, CatalogueFiltersModalListHandle | null>>
  >({});
  const [lastMainFocusIds, setLastMainFocusIds] = useState(
    getInitialCatalogueFiltersModalMainFocusIds
  );
  const [lastSelectedFocusId, setLastSelectedFocusId] = useState<string | null>(
    null
  );
  const selectedListViewportRef = useRef<HTMLDivElement | null>(null);
  const selectedListRef = useRef<HTMLDivElement | null>(null);
  const selectedListScrollFrameRef = useRef<number | null>(null);
  const mainFocusRetryFrameRef = useRef<number | null>(null);

  const updateSelectedListFadeState = useCallback(() => {
    const selectedList = selectedListRef.current;
    const selectedListViewport = selectedListViewportRef.current;

    if (!selectedList || !selectedListViewport) {
      return;
    }

    const maxScrollTop = Math.max(
      0,
      selectedList.scrollHeight - selectedList.clientHeight
    );
    const hasOverflow = maxScrollTop > 1;
    const isScrolledToBottom =
      hasOverflow && selectedList.scrollTop >= maxScrollTop - 8;

    selectedListViewport.toggleAttribute("data-at-bottom", isScrolledToBottom);
  }, []);

  const scheduleSelectedListBottomUpdate = useCallback(() => {
    if (selectedListScrollFrameRef.current !== null) {
      globalThis.cancelAnimationFrame(selectedListScrollFrameRef.current);
    }

    updateSelectedListFadeState();

    selectedListScrollFrameRef.current = globalThis.requestAnimationFrame(
      () => {
        selectedListScrollFrameRef.current = null;
        updateSelectedListFadeState();
      }
    );
  }, [updateSelectedListFadeState]);

  const handleSelectedListScroll = useCallback(
    (_event: UIEvent<HTMLDivElement>) => {
      scheduleSelectedListBottomUpdate();
    },
    [scheduleSelectedListBottomUpdate]
  );

  useEffect(() => {
    return () => {
      if (selectedListScrollFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(selectedListScrollFrameRef.current);
      }

      if (mainFocusRetryFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(mainFocusRetryFrameRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (filterTypes.includes(activeFilterType)) return;

    setActiveFilterType(filterTypes[0] ?? FilterType.Genres);
  }, [activeFilterType, filterTypes]);

  useEffect(() => {
    if (activeFilterType === displayedFilterType) return;

    setIsMainFading(true);

    const timeoutId = globalThis.window.setTimeout(() => {
      setDisplayedFilterType(activeFilterType);
    }, CATALOGUE_FILTERS_MODAL_FADE_SWAP_DELAY_MS);

    return () => globalThis.window.clearTimeout(timeoutId);
  }, [activeFilterType, displayedFilterType]);

  useEffect(() => {
    if (!isMainFading || activeFilterType !== displayedFilterType) return;

    const animationFrameId = globalThis.requestAnimationFrame(() => {
      setIsMainFading(false);
    });

    return () => globalThis.cancelAnimationFrame(animationFrameId);
  }, [activeFilterType, displayedFilterType, isMainFading]);

  const filteredItems = useMemo(
    () =>
      Object.fromEntries(
        Object.values(FilterType).map((filterType) => [
          filterType,
          getCatalogueFilterListItems(
            catalogueData[filterType].data,
            filterType,
            filtersSearchTerms[filterType],
            CATALOGUE_FILTERS_MODAL_FOCUS_PREFIX
          ),
        ])
      ) as Record<FilterType, CatalogueFilterListItem[]>,
    [catalogueData, filtersSearchTerms]
  );
  const selectedFilterItems = useMemo(
    () =>
      filterTypes.flatMap<SelectedCatalogueFilterItem>((filterType) => {
        const selectedValues = (values[filterType] ?? []) as Array<
          string | number
        >;

        if (selectedValues.length === 0) return [];

        return getCatalogueFilterListItems(
          catalogueData[filterType].data,
          filterType,
          "",
          CATALOGUE_FILTERS_MODAL_SELECTED_FOCUS_PREFIX
        )
          .filter((item) => selectedValues.includes(item.value))
          .map((item) => ({
            ...item,
            filterType,
            color: catalogueData[filterType].color,
          }));
      }),
    [catalogueData, filterTypes, values]
  );

  useLayoutEffect(() => {
    scheduleSelectedListBottomUpdate();
  }, [scheduleSelectedListBottomUpdate, selectedFilterItems.length]);

  useEffect(() => {
    const selectedList = selectedListRef.current;
    const resizeObserver =
      selectedList && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(scheduleSelectedListBottomUpdate)
        : null;

    if (selectedList) {
      resizeObserver?.observe(selectedList);
    }

    return () => resizeObserver?.disconnect();
  }, [scheduleSelectedListBottomUpdate]);

  const activeSearchFocusId =
    getCatalogueFiltersModalInputFocusId(activeFilterType);
  const activeItems = filteredItems[activeFilterType];
  const currentItemIndex = activeItems.findIndex(
    (item) => item.focusId === currentFocusId
  );
  const currentSelectedItemIndex = selectedFilterItems.findIndex(
    (item) => item.focusId === currentFocusId
  );
  const hasActiveSearchFocus = currentFocusId === activeSearchFocusId;
  const hasActiveItemFocus = currentItemIndex >= 0;
  const hasSelectedItemFocus = currentSelectedItemIndex >= 0;
  const lastMainFocusId = lastMainFocusIds[activeFilterType];
  const lastMainItemIndex = activeItems.findIndex(
    (item) => item.focusId === lastMainFocusId
  );
  const lastValidMainFocusId =
    lastMainFocusId === activeSearchFocusId || lastMainItemIndex >= 0
      ? lastMainFocusId
      : activeSearchFocusId;
  const lastSelectedItemIndex = selectedFilterItems.findIndex(
    (item) => item.focusId === lastSelectedFocusId
  );
  const lastValidSelectedFocusId =
    selectedFilterItems.length === 0
      ? null
      : lastSelectedItemIndex >= 0
        ? lastSelectedFocusId
        : selectedFilterItems[0].focusId;

  useEffect(() => {
    if (
      !visible ||
      !currentFocusId ||
      (!hasActiveSearchFocus && !hasActiveItemFocus)
    ) {
      return;
    }

    setLastMainFocusIds((currentFocusIds) =>
      currentFocusIds[activeFilterType] === currentFocusId
        ? currentFocusIds
        : {
            ...currentFocusIds,
            [activeFilterType]: currentFocusId,
          }
    );
  }, [
    activeFilterType,
    currentFocusId,
    hasActiveItemFocus,
    hasActiveSearchFocus,
    visible,
  ]);

  useEffect(() => {
    if (lastMainFocusId !== lastValidMainFocusId) {
      setLastMainFocusIds((currentFocusIds) =>
        currentFocusIds[activeFilterType] === lastValidMainFocusId
          ? currentFocusIds
          : {
              ...currentFocusIds,
              [activeFilterType]: lastValidMainFocusId,
            }
      );
    }
  }, [activeFilterType, lastMainFocusId, lastValidMainFocusId]);

  useEffect(() => {
    if (!visible || !currentFocusId || !hasSelectedItemFocus) {
      return;
    }

    setLastSelectedFocusId(currentFocusId);
  }, [currentFocusId, hasSelectedItemFocus, visible]);

  useEffect(() => {
    if (lastSelectedFocusId !== lastValidSelectedFocusId) {
      setLastSelectedFocusId(lastValidSelectedFocusId);
    }
  }, [lastSelectedFocusId, lastValidSelectedFocusId]);

  useEffect(() => {
    if (hasSelectedItemFocus) {
      scheduleSelectedListBottomUpdate();
    }
  }, [currentFocusId, hasSelectedItemFocus, scheduleSelectedListBottomUpdate]);

  const focusLastValidMainFocus = useCallback(() => {
    if (mainFocusRetryFrameRef.current !== null) {
      globalThis.cancelAnimationFrame(mainFocusRetryFrameRef.current);
      mainFocusRetryFrameRef.current = null;
    }

    if (
      lastValidMainFocusId !== activeSearchFocusId &&
      lastMainItemIndex >= 0
    ) {
      const targetItem = activeItems[lastMainItemIndex];

      const focusRememberedItem = () => {
        const focused =
          filterListRefs.current[activeFilterType]?.focusItemCentered(
            lastMainItemIndex
          ) ?? false;

        return focused || setFocus(targetItem.focusId);
      };

      if (!focusRememberedItem()) {
        mainFocusRetryFrameRef.current = globalThis.requestAnimationFrame(
          () => {
            mainFocusRetryFrameRef.current = null;
            focusRememberedItem();
          }
        );
      }

      return;
    }

    setFocus(activeSearchFocusId);
  }, [
    activeFilterType,
    activeItems,
    activeSearchFocusId,
    lastMainItemIndex,
    lastValidMainFocusId,
    setFocus,
  ]);

  const focusLastMainItem = focusLastValidMainFocus;

  const focusLastSelectedItem = useCallback(() => {
    if (!lastValidSelectedFocusId) return;

    setFocus(lastValidSelectedFocusId);
  }, [lastValidSelectedFocusId, setFocus]);

  const removeSelectedFilter = useCallback(
    (item: SelectedCatalogueFilterItem, index: number) => {
      const selectedValues = (values[item.filterType] ?? []) as Array<
        string | number
      >;
      const nextFocusTarget =
        selectedFilterItems[index + 1]?.focusId ??
        selectedFilterItems[index - 1]?.focusId;

      updateSearchParams({
        [item.filterType]: selectedValues.filter(
          (selectedValue) => selectedValue !== item.value
        ),
      });

      if (nextFocusTarget) {
        setFocus(nextFocusTarget);
        return;
      }

      focusLastValidMainFocus();
    },
    [
      focusLastValidMainFocus,
      selectedFilterItems,
      setFocus,
      updateSearchParams,
      values,
    ]
  );

  const clearSelectedFilters = useCallback(() => {
    const nextValues = filterTypes.reduce<
      Partial<Record<FilterType, Array<string | number>>>
    >((accumulator, filterType) => {
      accumulator[filterType] = [];
      return accumulator;
    }, {});

    updateSearchParams(nextValues as Partial<SearchGamesFormValues>);
    focusLastValidMainFocus();
  }, [filterTypes, focusLastValidMainFocus, updateSearchParams]);

  useNavigationScreenActions(
    visible && selectedFilterItems.length > 0
      ? {
          hold: {
            x: clearSelectedFilters,
          },
        }
      : {}
  );

  useCatalogueFiltersModalNavigation({
    visible,
    searchFocusId: activeSearchFocusId,
    items: activeItems,
    selectedItems: selectedFilterItems,
    focusItem: (index, alignment) =>
      filterListRefs.current[activeFilterType]?.focusItem(index, alignment) ??
      false,
    focusItemCentered: (index) =>
      filterListRefs.current[activeFilterType]?.focusItemCentered(index) ??
      false,
    focusLastMainItem,
    focusLastSelectedItem,
  });

  const displayedItems = filteredItems[displayedFilterType];
  const displayedFilterLabel = catalogueData[displayedFilterType].label;
  const catalogueFiltersModalContent = useMemo(
    () => (
      <div className="catalogue-filters-modal__content">
        <div className="catalogue-filters-modal__main-shell">
          <div className="catalogue-filters-modal__main">
            <Input
              className="catalogue-filters-modal__search"
              focusId={getCatalogueFiltersModalInputFocusId(
                displayedFilterType
              )}
              type="text"
              placeholder={`Search ${displayedFilterLabel.toLowerCase()}`}
              iconLeft={<MagnifyingGlassIcon size={24} />}
              value={filtersSearchTerms[displayedFilterType] ?? ""}
              onChange={(event) =>
                setFiltersSearchTerms((previousState) => ({
                  ...previousState,
                  [displayedFilterType]: event.target.value,
                }))
              }
              autoComplete="off"
              spellCheck={false}
            />

            <div
              className="catalogue-filters-modal__list-fade"
              data-fading={isMainFading || undefined}
            >
              <CatalogueFiltersModalList
                ref={(handle) => {
                  filterListRefs.current[displayedFilterType] = handle;
                }}
                name={displayedFilterType}
                color={catalogueData[displayedFilterType].color}
                items={displayedItems}
                values={values}
                updateSearchParams={updateSearchParams}
              />
            </div>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {selectedFilterItems.length > 0 ? (
            <motion.div
              key="selected-filters"
              className="catalogue-filters-modal__secondary-sidebar-shell"
              initial={{ width: 0, flexBasis: 0 }}
              animate={{ width: "16rem", flexBasis: "16rem" }}
              exit={{ width: 0, flexBasis: 0 }}
              transition={{
                duration: 0.22,
                ease: [0.4, 0, 0.2, 1],
              }}
            >
              <motion.aside
                className="catalogue-filters-modal__secondary-sidebar"
                aria-label="Selected filters"
                initial={{ opacity: 0 }}
                animate={{
                  opacity: 1,
                  transition: {
                    duration: 0.14,
                    delay: 0.04,
                    ease: "easeOut",
                  },
                }}
                exit={{
                  opacity: 0,
                  transition: {
                    duration: 0.08,
                    ease: "easeOut",
                  },
                }}
              >
                <div
                  ref={selectedListViewportRef}
                  className="catalogue-filters-modal__selected-list-viewport"
                >
                  <div
                    ref={selectedListRef}
                    className="catalogue-filters-modal__selected-list"
                    onScroll={handleSelectedListScroll}
                  >
                    {selectedFilterItems.map((item, index) => (
                      <CatalogueFilterCheckbox
                        key={`${item.filterType}-${item.value}`}
                        id={`${CATALOGUE_FILTERS_MODAL_SELECTED_FOCUS_PREFIX}-${item.filterType}-${item.label}`}
                        focusId={item.focusId}
                        label={item.label}
                        color={item.color}
                        checked
                        variant="remove"
                        onChange={() => removeSelectedFilter(item, index)}
                      />
                    ))}
                  </div>
                  <div
                    className="catalogue-filters-modal__selected-list-fade"
                    aria-hidden
                  />
                </div>

                <div className="catalogue-filters-modal__selected-actions">
                  <FocusItem focusable={false} asChild>
                    <button
                      type="button"
                      className="catalogue-filters-modal__clear-selected-button"
                      onClick={clearSelectedFilters}
                    >
                      <span
                        className="catalogue-filters-modal__clear-selected-icon"
                        aria-hidden
                      >
                        <XIcon size={14} weight="bold" />
                      </span>
                      <Typography variant="label">Hold to Clear</Typography>
                    </button>
                  </FocusItem>
                </div>
              </motion.aside>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    ),
    [
      catalogueData,
      clearSelectedFilters,
      displayedFilterLabel,
      displayedFilterType,
      displayedItems,
      filtersSearchTerms,
      isMainFading,
      removeSelectedFilter,
      selectedFilterItems,
      updateSearchParams,
      values,
    ]
  );

  const tabs = useMemo(
    () =>
      filterTypes.map((filterType) => ({
        id: filterType,
        label: catalogueData[filterType].label,
        content: catalogueFiltersModalContent,
      })),
    [catalogueData, catalogueFiltersModalContent, filterTypes]
  );

  return (
    <SidebarModal
      title="Filters"
      visible={visible}
      onClose={onClose}
      className="catalogue-filters-modal"
      ariaLabel="Catalogue filters"
      activeTabId={activeFilterType}
      onActiveTabChange={(tabId) => setActiveFilterType(tabId as FilterType)}
      contentEntryFocusId={lastValidMainFocusId}
      tabs={tabs}
    />
  );
}
