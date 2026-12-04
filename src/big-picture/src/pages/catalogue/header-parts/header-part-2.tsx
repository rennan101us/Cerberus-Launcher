import { DeviceDesktopIcon } from "@primer/octicons-react";
import { AppleLogoIcon, ColumnsIcon, CpuIcon, FunnelIcon, GameControllerIcon, RowsIcon, SortAscendingIcon, WrenchIcon } from "@phosphor-icons/react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ClassicsIcon } from "@renderer/pages/library/category-filter";
import { BumperBadge, Button, Chip, DropdownSelect, FocusItem, GridFocusGroup, Tabs, type TabsItem, Typography } from "../../../components";
import { useNavigationActions } from "../../../hooks";
import { useNavigationStore } from "../../../stores";
import { CATALOGUE_CLEAR_FILTERS_ID, CATALOGUE_FILTERS_BUTTON_ID, CATALOGUE_HEADER_CONTROLS_REGION_ID, CATALOGUE_HIDDEN_FILTERS_BUTTON_ID, CATALOGUE_LAYOUT_TOGGLE_BUTTON_ID, CATALOGUE_MODE_CLASSICS_ID, CATALOGUE_MODE_MODERN_ID, CATALOGUE_SORT_SELECT_ID, getCatalogueActiveFilterChipFocusId } from "../navigation";
import { CATALOGUE_SORT_OPTIONS, type CatalogueSortValue, type CatalogueMode, FilterType } from "../use-catalogue-data";
import { useCatalogueHeaderNavigation } from "../use-catalogue-header-navigation";
import { EMPTY_FILTER_MEASUREMENTS, areFilterMeasurementsEqual, getVisibleFilterLayout, getFilterItemKey } from "./header-part-1";
import type { HeaderProps, FilterItem, HeaderFilterMeasurements } from "./header-part-1";

export function CatalogueHeader({
  values,
  updateSearchParams,
  catalogueData,
  onOpenFilters,
  activePlatformTab = "games",
  onPlatformTabChange,
  hasActivePcPortSource = false,
  cardOrientation = "horizontal",
  onToggleCardOrientation,
}: Readonly<HeaderProps>) {
  const {
    mode = "modern",
    title,
    platforms,
    genres,
    tags,
    publishers,
    developers,
    downloadSourceFingerprints,
  } = values;
  const { setFocus } = useNavigationActions();
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const filtersContainerRef = useRef<HTMLDivElement | null>(null);
  const filtersMeasurementsRef = useRef<HTMLDivElement | null>(null);
  const [filterMeasurements, setFilterMeasurements] = useState(
    EMPTY_FILTER_MEASUREMENTS
  );
  const selectedSortOption =
    CATALOGUE_SORT_OPTIONS.find(
      (option) =>
        option.sortBy === values.sortBy && option.sortOrder === values.sortOrder
    ) ?? CATALOGUE_SORT_OPTIONS[0];

  const activeFilters = useMemo<FilterItem[]>(
    () => [
      ...(mode === "classics"
        ? (platforms?.map((value) => {
            const label =
              Object.entries(catalogueData[FilterType.Platforms].data).find(
                ([, platformKey]) => platformKey === value
              )?.[0] ?? value;

            return {
              type: FilterType.Platforms,
              label,
              value,
            };
          }) ?? [])
        : []),
      ...(genres?.map((value) => ({
        type: FilterType.Genres,
        label: value,
        value,
      })) ?? []),
      ...(mode === "modern"
        ? (tags?.map((id) => {
            const name =
              Object.entries(catalogueData[FilterType.Tags].data).find(
                ([, tagId]) => tagId === id
              )?.[0] ?? id.toString();

            return {
              type: FilterType.Tags,
              label: name,
              value: id,
            };
          }) ?? [])
        : []),
      ...(publishers?.map((value) => ({
        type: FilterType.Publishers,
        label: value,
        value,
      })) ?? []),
      ...(developers?.map((value) => ({
        type: FilterType.Developers,
        label: value,
        value,
      })) ?? []),
      ...(downloadSourceFingerprints?.map((value) => {
        const label =
          Object.entries(
            catalogueData[FilterType.DownloadSourceFingerprints].data
          ).find(([, fingerprint]) => fingerprint === value)?.[0] ?? value;

        return {
          type: FilterType.DownloadSourceFingerprints,
          label,
          value,
        };
      }) ?? []),
    ],
    [
      catalogueData,
      developers,
      downloadSourceFingerprints,
      genres,
      mode,
      platforms,
      publishers,
      tags,
    ]
  );

  useLayoutEffect(() => {
    if (!activeFilters.length) {
      setFilterMeasurements((current) =>
        areFilterMeasurementsEqual(current, EMPTY_FILTER_MEASUREMENTS)
          ? current
          : EMPTY_FILTER_MEASUREMENTS
      );
      return;
    }

    let frameId = 0;

    const measureFilters = () => {
      const filtersContainer = filtersContainerRef.current;
      const measurementsRoot = filtersMeasurementsRef.current;

      if (!filtersContainer || !measurementsRoot) return;

      const computedStyles = globalThis.getComputedStyle(filtersContainer);
      const nextMeasurements: HeaderFilterMeasurements = {
        containerWidth: filtersContainer.getBoundingClientRect().width,
        gap:
          Number.parseFloat(computedStyles.columnGap || computedStyles.gap) ||
          0,
        chipWidths: {},
        hiddenChipWidths: {},
        clearAllWidth:
          measurementsRoot
            .querySelector<HTMLElement>("[data-catalogue-clear-all-measure]")
            ?.getBoundingClientRect().width ?? 0,
      };

      measurementsRoot
        .querySelectorAll<HTMLElement>("[data-catalogue-filter-measure-key]")
        .forEach((element) => {
          const { catalogueFilterMeasureKey } = element.dataset;

          if (!catalogueFilterMeasureKey) return;

          nextMeasurements.chipWidths[catalogueFilterMeasureKey] =
            element.getBoundingClientRect().width;
        });

      measurementsRoot
        .querySelectorAll<HTMLElement>("[data-catalogue-hidden-filters-count]")
        .forEach((element) => {
          const count = Number.parseInt(
            element.dataset.catalogueHiddenFiltersCount ?? "",
            10
          );

          if (!Number.isFinite(count)) return;

          nextMeasurements.hiddenChipWidths[count] =
            element.getBoundingClientRect().width;
        });

      setFilterMeasurements((current) =>
        areFilterMeasurementsEqual(current, nextMeasurements)
          ? current
          : nextMeasurements
      );
    };

    const scheduleMeasure = () => {
      globalThis.cancelAnimationFrame(frameId);
      frameId = globalThis.requestAnimationFrame(measureFilters);
    };

    scheduleMeasure();

    if (typeof ResizeObserver === "undefined") {
      return () => {
        globalThis.cancelAnimationFrame(frameId);
      };
    }

    const resizeObserver = new ResizeObserver(scheduleMeasure);

    if (filtersContainerRef.current) {
      resizeObserver.observe(filtersContainerRef.current);
    }

    if (filtersMeasurementsRef.current) {
      resizeObserver.observe(filtersMeasurementsRef.current);
    }

    return () => {
      globalThis.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
    };
  }, [activeFilters]);

  const { hiddenCount: hiddenFiltersCount, visibleCount: visibleFilterCount } =
    useMemo(
      () => getVisibleFilterLayout(activeFilters, filterMeasurements),
      [activeFilters, filterMeasurements]
    );
  const visibleFilters = useMemo(
    () => activeFilters.slice(0, visibleFilterCount),
    [activeFilters, visibleFilterCount]
  );
  const hiddenFilterCountOptions = useMemo(
    () => Array.from({ length: activeFilters.length }, (_, index) => index + 1),
    [activeFilters.length]
  );
  const chipFocusIds = visibleFilters.map((filter) =>
    getCatalogueActiveFilterChipFocusId(filter.type, filter.value)
  );
  const headerFocusIds = [
    ...chipFocusIds,
    ...(hiddenFiltersCount > 0 ? [CATALOGUE_HIDDEN_FILTERS_BUTTON_ID] : []),
    ...(activeFilters.length > 0 ? [CATALOGUE_CLEAR_FILTERS_ID] : []),
    ...(activePlatformTab !== "crossover-tools"
      ? [
          CATALOGUE_FILTERS_BUTTON_ID,
          ...(onToggleCardOrientation
            ? [CATALOGUE_LAYOUT_TOGGLE_BUTTON_ID]
            : []),
          CATALOGUE_SORT_SELECT_ID,
        ]
      : []),
  ];
  const activeGridRegionId =
    activePlatformTab === "pc-port"
      ? "catalogue-pc-port-grid"
      : activePlatformTab === "mac-native"
        ? "catalogue-macos-grid"
        : activePlatformTab === "switch1"
          ? "catalogue-switch1-grid"
          : activePlatformTab === "switch2"
            ? "catalogue-switch2-grid"
            : activePlatformTab === "crossover-tools"
              ? "catalogue-blood-wine-grid"
              : "catalogue-grid";
  const navigationOverridesById = useCatalogueHeaderNavigation(
    headerFocusIds,
    activeGridRegionId
  );
  const hasActiveFilters = Boolean(title) || activeFilters.length > 0;
  const hiddenFiltersLabel = `+${hiddenFiltersCount}`;
  type UnifiedCatalogueMode =
    | "modern"
    | "pc-port"
    | "mac-native"
    | "switch1"
    | "switch2"
    | "classics"
    | "crossover-tools";

  const activeUnifiedMode: UnifiedCatalogueMode =
    activePlatformTab === "games"
      ? mode
      : (activePlatformTab as UnifiedCatalogueMode);

  const handleUnifiedModeChange = (nextMode: UnifiedCatalogueMode) => {
    if (nextMode === "modern" || nextMode === "classics") {
      onPlatformTabChange?.("games");
      handleModeChange(nextMode);
    } else {
      onPlatformTabChange?.(nextMode);
    }
  };

  const modeTabItems: Array<TabsItem<UnifiedCatalogueMode>> = [
    {
      id: CATALOGUE_MODE_MODERN_ID,
      value: "modern",
      label: (
        <span className="catalogue-header__mode-tab-content">
          <DeviceDesktopIcon
            size={16}
            className="catalogue-header__mode-tab-icon"
            aria-hidden="true"
          />
          <span>PC</span>
        </span>
      ),
      navigationOverrides: navigationOverridesById[CATALOGUE_MODE_MODERN_ID],
    },
    ...(hasActivePcPortSource
      ? [
          {
            id: "catalogue-mode-pc-port",
            value: "pc-port" as const,
            label: (
              <span className="catalogue-header__mode-tab-content">
                <CpuIcon size={16} color="#ffffff" aria-hidden="true" />
                <span>PC-Port</span>
              </span>
            ),
            navigationOverrides:
              navigationOverridesById["catalogue-mode-pc-port"],
          },
        ]
      : []),
    {
      id: "catalogue-mode-macos",
      value: "mac-native",
      label: (
        <span className="catalogue-header__mode-tab-content">
          <AppleLogoIcon size={16} color="#ffffff" aria-hidden="true" />
          <span>macOS</span>
        </span>
      ),
      navigationOverrides: navigationOverridesById["catalogue-mode-macos"],
    },
    {
      id: "catalogue-mode-switch1",
      value: "switch1",
      label: (
        <span className="catalogue-header__mode-tab-content">
          <GameControllerIcon size={16} color="#ffffff" aria-hidden="true" />
          <span>Switch 1</span>
        </span>
      ),
      navigationOverrides: navigationOverridesById["catalogue-mode-switch1"],
    },
    {
      id: "catalogue-mode-switch2",
      value: "switch2",
      label: (
        <span className="catalogue-header__mode-tab-content">
          <GameControllerIcon
            size={16}
            weight="fill"
            color="#ffffff"
            aria-hidden="true"
          />
          <span>Switch 2</span>
        </span>
      ),
      navigationOverrides: navigationOverridesById["catalogue-mode-switch2"],
    },
    {
      id: CATALOGUE_MODE_CLASSICS_ID,
      value: "classics",
      label: (
        <span className="catalogue-header__mode-tab-content">
          <ClassicsIcon
            size={16}
            className="catalogue-header__mode-tab-icon catalogue-header__mode-tab-icon--classics"
          />
          <span>Classics</span>
        </span>
      ),
      navigationOverrides: navigationOverridesById[CATALOGUE_MODE_CLASSICS_ID],
    },
    {
      id: "catalogue-mode-other",
      value: "crossover-tools",
      label: (
        <span className="catalogue-header__mode-tab-content">
          <WrenchIcon size={16} color="#ffffff" aria-hidden="true" />
          <span>Outros</span>
        </span>
      ),
      navigationOverrides: navigationOverridesById["catalogue-mode-other"],
    },
  ];

  const restoreHeaderFocus = (sourceId: string, targetId: string) => {
    if (currentFocusId !== sourceId) return;

    globalThis.requestAnimationFrame(() => {
      setFocus(targetId);
    });
  };

  const handleRemoveFilter = (
    { type, value }: FilterItem,
    visibleFilterIndex: number
  ) => {
    const currentFilters = values[type];
    if (!currentFilters) return;

    const sourceId = getCatalogueActiveFilterChipFocusId(type, value);
    const nextFilters = activeFilters.filter(
      (filter) => !(filter.type === type && filter.value === value)
    );
    const nextLayout = getVisibleFilterLayout(nextFilters, filterMeasurements);
    const nextVisibleFilters = nextFilters.slice(0, nextLayout.visibleCount);
    const nextVisibleFilter =
      nextVisibleFilters[visibleFilterIndex] ??
      nextVisibleFilters[visibleFilterIndex - 1];
    const targetId = nextVisibleFilter
      ? getCatalogueActiveFilterChipFocusId(
          nextVisibleFilter.type,
          nextVisibleFilter.value
        )
      : nextLayout.hiddenCount > 0
        ? CATALOGUE_HIDDEN_FILTERS_BUTTON_ID
        : nextFilters.length > 0
          ? CATALOGUE_CLEAR_FILTERS_ID
          : CATALOGUE_FILTERS_BUTTON_ID;

    updateSearchParams({
      [type]: currentFilters.filter((item) => item !== value),
    });
    restoreHeaderFocus(sourceId, targetId);
  };

  const handleRemoveAllFilters = () => {
    updateSearchParams({
      platforms: [],
      genres: [],
      tags: [],
      publishers: [],
      developers: [],
      downloadSourceFingerprints: [],
    });
    restoreHeaderFocus(CATALOGUE_CLEAR_FILTERS_ID, CATALOGUE_FILTERS_BUTTON_ID);
  };

  const handleOpenHiddenFilters = useCallback(() => {
    onOpenFilters();
  }, [onOpenFilters]);

  const handleModeChange = useCallback(
    (nextMode: CatalogueMode) => {
      if (mode === nextMode) return;

      updateSearchParams({
        mode: nextMode,
      });
    },
    [mode, updateSearchParams]
  );

  const handleSortChange = (value: CatalogueSortValue) => {
    const sortOption =
      CATALOGUE_SORT_OPTIONS.find((option) => option.value === value) ??
      CATALOGUE_SORT_OPTIONS[0];

    updateSearchParams({
      sortBy: sortOption.sortBy,
      sortOrder: sortOption.sortOrder,
    });
  };

  return (
    <GridFocusGroup
      regionId={CATALOGUE_HEADER_CONTROLS_REGION_ID}
      className="catalogue-header"
    >
      <div className="catalogue-header__summary">
        <div className="catalogue-header__search-term">
          {hasActiveFilters ? (
            <Typography
              variant="label"
              className="catalogue-header__search-term-text"
            >
              Showing search results for {title && <q>{title}</q>}
            </Typography>
          ) : (
            <Typography
              variant="label"
              className="catalogue-header__search-term-text"
            >
              Sorted by: {selectedSortOption.label}
            </Typography>
          )}
        </div>

        <div className="catalogue-header__filters">
          {activeFilters.length > 0 ? (
            <>
              <div
                ref={filtersContainerRef}
                className="catalogue-header__filters-container"
              >
                {visibleFilters.map((filter, index) => {
                  const focusId = getCatalogueActiveFilterChipFocusId(
                    filter.type,
                    filter.value
                  );

                  return (
                    <Chip
                      key={`${filter.type}-${filter.value}`}
                      color={catalogueData[filter.type].color}
                      label={filter.label}
                      focusId={focusId}
                      focusNavigationOverrides={
                        navigationOverridesById[focusId]
                      }
                      onRemove={() => handleRemoveFilter(filter, index)}
                    />
                  );
                })}

                {hiddenFiltersCount > 0 ? (
                  <Chip
                    focusId={CATALOGUE_HIDDEN_FILTERS_BUTTON_ID}
                    label={hiddenFiltersLabel}
                    onClick={handleOpenHiddenFilters}
                    focusNavigationOverrides={
                      navigationOverridesById[
                        CATALOGUE_HIDDEN_FILTERS_BUTTON_ID
                      ]
                    }
                  />
                ) : null}

                <FocusItem
                  id={CATALOGUE_CLEAR_FILTERS_ID}
                  actions={{ primary: handleRemoveAllFilters }}
                  navigationOverrides={
                    navigationOverridesById[CATALOGUE_CLEAR_FILTERS_ID]
                  }
                  asChild
                >
                  <button
                    type="button"
                    className="catalogue-header__filters__clear-button"
                    onClick={handleRemoveAllFilters}
                  >
                    <Typography
                      variant="label"
                      className="catalogue-header__filters__clear-button-text"
                    >
                      Clear all
                    </Typography>
                  </button>
                </FocusItem>
              </div>

              <div
                ref={filtersMeasurementsRef}
                className="catalogue-header__filters-measurements"
                aria-hidden="true"
              >
                {activeFilters.map((filter) => {
                  const filterKey = getFilterItemKey(filter);

                  return (
                    <div
                      key={`measure-${filterKey}`}
                      data-catalogue-filter-measure-key={filterKey}
                    >
                      <Chip
                        color={catalogueData[filter.type].color}
                        label={filter.label}
                        onRemove={() => undefined}
                      />
                    </div>
                  );
                })}

                {hiddenFilterCountOptions.map((count) => (
                  <div
                    key={`measure-hidden-${count}`}
                    data-catalogue-hidden-filters-count={count}
                  >
                    <Chip label={`+${count}`} />
                  </div>
                ))}

                <button
                  type="button"
                  className="catalogue-header__filters__clear-button"
                  data-catalogue-clear-all-measure
                >
                  <Typography
                    variant="label"
                    className="catalogue-header__filters__clear-button-text"
                  >
                    Clear all
                  </Typography>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="catalogue-header__actions">
        {activePlatformTab !== "crossover-tools" ? (
          <div className="catalogue-header__controls-row">
            <Button
              className="catalogue-header__filters-button catalogue-header__icon-button"
              variant="rounded"
              icon={<FunnelIcon size={20} />}
              aria-label="Filters"
              title="Filters"
              focusId={CATALOGUE_FILTERS_BUTTON_ID}
              focusNavigationOverrides={
                navigationOverridesById[CATALOGUE_FILTERS_BUTTON_ID]
              }
              onClick={onOpenFilters}
            >
              {null}
            </Button>

            {onToggleCardOrientation ? (
              <Button
                className="catalogue-header__layout-button catalogue-header__icon-button"
                variant="rounded"
                icon={
                  cardOrientation === "vertical" ? (
                    <ColumnsIcon size={20} />
                  ) : (
                    <RowsIcon size={20} />
                  )
                }
                aria-label={
                  cardOrientation === "vertical" ? "Vertical" : "Horizontal"
                }
                title={
                  cardOrientation === "vertical" ? "Vertical" : "Horizontal"
                }
                focusId={CATALOGUE_LAYOUT_TOGGLE_BUTTON_ID}
                focusNavigationOverrides={
                  navigationOverridesById[CATALOGUE_LAYOUT_TOGGLE_BUTTON_ID]
                }
                onClick={onToggleCardOrientation}
              >
                {null}
              </Button>
            ) : null}

            <div className="catalogue-header__sort">
              <DropdownSelect
                className="catalogue-header__sort-select"
                label="Sort by"
                hideLabel
                leadingIcon={<SortAscendingIcon size={22} />}
                ariaLabel={`Sort catalogue games (${selectedSortOption.label})`}
                focusId={CATALOGUE_SORT_SELECT_ID}
                focusNavigationOverrides={
                  navigationOverridesById[CATALOGUE_SORT_SELECT_ID]
                }
                value={selectedSortOption.value}
                options={CATALOGUE_SORT_OPTIONS.map(({ value, label }) => ({
                  value,
                  label,
                }))}
                onValueChange={handleSortChange}
              />
            </div>
          </div>
        ) : null}

        <div className="catalogue-header__platform-tabs">
          <BumperBadge label="LB" />
          <Tabs
            className="catalogue-header__mode-tabs"
            items={modeTabItems}
            value={activeUnifiedMode}
            onValueChange={handleUnifiedModeChange}
            manageFocusRegion={false}
            itemsFocusable={false}
            globalBumperNavigation
            variant="default"
            ariaLabel="Catalogue mode"
          />
          <BumperBadge label="RB" />
        </div>
      </div>
    </GridFocusGroup>
  );
}
