import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { BumperBadge, Button, DropdownSelect, type DropdownSelectOption, HorizontalFocusGroup, Input, Tabs, type TabsItem } from "../../../../common";
import { FunnelIcon, ListDashesIcon, MagnifyingGlassIcon, PlusIcon, SortAscendingIcon, SquaresFourIcon, StackIcon } from "@phosphor-icons/react";
import { NavigationService, type FocusOverrides } from "../../../../../services";
import { getLibraryFiltersTabFocusId, LIBRARY_FILTERS_FILTER_SELECT_ID, LIBRARY_FILTERS_GRID_VIEW_BUTTON_ID, LIBRARY_FILTERS_SEARCH_INPUT_ID, LIBRARY_FILTERS_SORT_SELECT_ID, LIBRARY_FILTERS_TOOLBAR_REGION_ID, LIBRARY_HERO_ACTIONS_REGION_ID } from "../../navigation";
import { countGamesInCollection, type LibraryFilterTab, type LibraryViewMode } from "../../library-data";
import "../filters.scss";
import { TITLE_COMPARE_COLLECTIONS, SORT_OPTIONS, FILTER_OPTIONS } from "./filters-part-1";
import type { LibraryFiltersProps } from "./filters-part-1";

export function LibraryFilters({
  selectedTab,
  onSelectedTabChange,
  viewMode,
  onViewModeChange,
  sortBy,
  onSortByChange,
  filterBy,
  onFilterByChange,
  search,
  onSearchChange,
  counts,
  library,
  collections,
  firstContentItemId = null,
  onAddGame,
}: Readonly<LibraryFiltersProps>) {
  const { t } = useTranslation("big_picture");

  const viewOptions = useMemo<Array<DropdownSelectOption<LibraryViewMode>>>(
    () => [
      {
        value: "shelves",
        label: t("Shelves view", { defaultValue: "Sessões" }),
        icon: <StackIcon size={20} />,
      },
      {
        value: "grid",
        label: t("Grid view", { defaultValue: "Grade" }),
        icon: <SquaresFourIcon size={20} />,
      },
      {
        value: "list",
        label: t("List view", { defaultValue: "Lista" }),
        icon: <ListDashesIcon size={20} />,
      },
    ],
    [t]
  );

  const tabItems = useMemo(() => {
    const sortedCollections = [...collections].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, TITLE_COMPARE_COLLECTIONS)
    );

    const builtins: Array<{
      id: string;
      value: LibraryFilterTab;
      label: string;
    }> = [
      {
        id: getLibraryFiltersTabFocusId("all"),
        value: "all",
        label: `Todos (${counts.all})`,
      },
      {
        id: getLibraryFiltersTabFocusId("favorites"),
        value: "favorites",
        label: `Favoritos (${counts.favorites})`,
      },
      {
        id: getLibraryFiltersTabFocusId("backlog"),
        value: "backlog",
        label: `Backlog (${counts.backlog})`,
      },
      {
        id: getLibraryFiltersTabFocusId("classics"),
        value: "classics",
        label: `Clássicos (${counts.classics})`,
      },
    ];

    const collectionSpecs = sortedCollections.map((collection) => ({
      id: getLibraryFiltersTabFocusId(collection.id),
      value: collection.id,
      label: `${collection.name} (${countGamesInCollection(library, collection.id)})`,
    }));

    return [...builtins, ...collectionSpecs] satisfies Array<
      TabsItem<LibraryFilterTab>
    >;
  }, [collections, counts, library]);

  const toolbarUpOverride = {
    type: "region" as const,
    regionId: LIBRARY_HERO_ACTIONS_REGION_ID,
    entryDirection: "up" as const,
  };
  const contentDownOverride = firstContentItemId
    ? ({
        type: "item" as const,
        itemId: firstContentItemId,
      } as const)
    : ({
        type: "block" as const,
      } as const);

  const toolbarNavigationOverrides: FocusOverrides = useMemo(
    () => ({
      up: toolbarUpOverride,
      down: contentDownOverride,
    }),
    [contentDownOverride]
  );

  const ADD_GAME_BUTTON_ID = "bp-library-add-custom-game-btn";

  const searchNavigationOverrides: FocusOverrides = {
    left: { type: "block" },
    right: { type: "item", itemId: LIBRARY_FILTERS_SORT_SELECT_ID },
    up: toolbarUpOverride,
    down: contentDownOverride,
  };
  const sortNavigationOverrides: FocusOverrides = {
    left: { type: "item", itemId: LIBRARY_FILTERS_SEARCH_INPUT_ID },
    right: { type: "item", itemId: LIBRARY_FILTERS_FILTER_SELECT_ID },
    up: toolbarUpOverride,
    down: contentDownOverride,
  };
  const filterNavigationOverrides: FocusOverrides = {
    left: { type: "item", itemId: LIBRARY_FILTERS_SORT_SELECT_ID },
    right: { type: "item", itemId: LIBRARY_FILTERS_GRID_VIEW_BUTTON_ID },
    up: toolbarUpOverride,
    down: contentDownOverride,
  };
  const viewNavigationOverrides: FocusOverrides = {
    left: { type: "item", itemId: LIBRARY_FILTERS_FILTER_SELECT_ID },
    right: onAddGame
      ? { type: "item", itemId: ADD_GAME_BUTTON_ID }
      : { type: "block" },
    up: toolbarUpOverride,
    down: contentDownOverride,
  };
  const addGameNavigationOverrides: FocusOverrides = {
    left: { type: "item", itemId: LIBRARY_FILTERS_GRID_VIEW_BUTTON_ID },
    right: { type: "block" },
    up: toolbarUpOverride,
    down: contentDownOverride,
  };

  return (
    <div className="library-filters">
      <HorizontalFocusGroup
        className="library-filters__controls-group"
        regionId={LIBRARY_FILTERS_TOOLBAR_REGION_ID}
        navigationOverrides={toolbarNavigationOverrides}
      >
        <div className="library-filters__action-row">
          <div className="library-filters__search">
            <Input
              focusId={LIBRARY_FILTERS_SEARCH_INPUT_ID}
              focusNavigationOverrides={searchNavigationOverrides}
              type="text"
              placeholder={t("Search library", {
                defaultValue: "Pesquisar biblioteca",
              })}
              iconLeft={<MagnifyingGlassIcon size={18} />}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>

          <div className="library-filters__view-actions">
            <DropdownSelect
              className="library-filters__icon-select"
              iconOnly
              leadingIcon={<SortAscendingIcon size={20} />}
              ariaLabel={t("Sort library by", {
                defaultValue: "Ordenar biblioteca",
              })}
              focusId={LIBRARY_FILTERS_SORT_SELECT_ID}
              focusNavigationOverrides={sortNavigationOverrides}
              value={sortBy}
              options={SORT_OPTIONS.map((option) => ({
                ...option,
                label: t(option.label),
              }))}
              onValueChange={onSortByChange}
            />

            <DropdownSelect
              className="library-filters__icon-select"
              iconOnly
              leadingIcon={<FunnelIcon size={20} />}
              ariaLabel={t("Filter library games", {
                defaultValue: "Filtrar biblioteca",
              })}
              focusId={LIBRARY_FILTERS_FILTER_SELECT_ID}
              focusNavigationOverrides={filterNavigationOverrides}
              value={filterBy}
              options={FILTER_OPTIONS.map((option) => ({
                ...option,
                label: t(option.label),
              }))}
              onValueChange={onFilterByChange}
            />

            <DropdownSelect
              className="library-filters__icon-select library-filters__icon-select--view"
              iconOnly
              ariaLabel={t("View mode", {
                defaultValue: "Modo de visualização",
              })}
              focusId={LIBRARY_FILTERS_GRID_VIEW_BUTTON_ID}
              focusNavigationOverrides={viewNavigationOverrides}
              value={viewMode}
              options={viewOptions}
              onValueChange={onViewModeChange}
            />
          </div>

          {onAddGame && (
            <div style={{ marginLeft: "auto", flexShrink: 0 }}>
              <Button
                focusId={ADD_GAME_BUTTON_ID}
                focusNavigationOverrides={addGameNavigationOverrides}
                variant="secondary"
                size="small"
                icon={<PlusIcon size={16} />}
                onClick={onAddGame}
              >
                Adicionar jogo
              </Button>
            </div>
          )}
        </div>

        <div className="library-filters__tabs">
          <BumperBadge label="LB" />

          <div className="library-filters__tabs-and-search">
            <Tabs
              className="library-filters-tabs"
              items={tabItems}
              value={selectedTab}
              onValueChange={onSelectedTabChange}
              manageFocusRegion={false}
              itemsFocusable={false}
              globalBumperNavigation
              onRightBumperAtEnd={() => {
                NavigationService.getInstance().setFocus(
                  LIBRARY_FILTERS_SEARCH_INPUT_ID
                );
              }}
              ariaLabel="Library filters"
            />
          </div>

          <BumperBadge label="RB" />
        </div>
      </HorizontalFocusGroup>
    </div>
  );
}
