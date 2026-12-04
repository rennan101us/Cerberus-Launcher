import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FocusItem, Input, RouteAnchor, ScrollArea, VerticalFocusGroup } from "../../../components";
import { IS_DESKTOP } from "../../../constants";
import { useSearch } from "../../../hooks";
import { getPreferredGameAssets, getItemFocusTarget } from "../../../helpers";
import { initializeBigPictureDownloadsStore, useBigPictureDownloadsStore } from "../../../stores/downloads.store";
import type { FocusOverrides } from "../../../services";
import { BIG_PICTURE_SIDEBAR_POWER_ID, BIG_PICTURE_SIDEBAR_LIBRARY_LIST_REGION_ID, BIG_PICTURE_SIDEBAR_LIBRARY_SEARCH_ID, getBigPictureContentSidebarReturnTargetFromPathname, getBigPictureGameRouteMatch, getBigPictureSidebarLibraryGameFocusId, normalizeBigPicturePathname } from "../../navigation";
import { getInitialSidebarLibraryFilter, SIDEBAR_LIBRARY_FILTER_STORAGE_KEY, filterSidebarLibraryGames, SIDEBAR_LIBRARY_FILTER_FOCUS_IDS, SIDEBAR_LIBRARY_FILTERS, getSidebarLibraryFilterIcon, getSidebarGameStatus } from "./index-part-1";
import type { SidebarLibraryProps } from "./index-part-2";
import type { SidebarLibraryFilter } from "./index-part-1";

export function _SidebarLibrary({
  library,
  runningGamesById,
  onOpenContextMenu,
}: Readonly<SidebarLibraryProps>) {
  const { t } = useTranslation("big_picture");
  const { pathname } = useLocation();
  const lastDownloadPacket = useBigPictureDownloadsStore(
    (state) => state.lastPacket
  );
  const extractionProgressByGameId = useBigPictureDownloadsStore(
    (state) => state.extractionProgressByGameId
  );
  const runningGameIds = useMemo(
    () => new Set(Object.keys(runningGamesById)),
    [runningGamesById]
  );
  const [selectedLibraryFilter, setSelectedLibraryFilter] =
    useState<SidebarLibraryFilter>(getInitialSidebarLibraryFilter);
  const normalizedPathname = normalizeBigPicturePathname(pathname);
  const activeGameRoute = getBigPictureGameRouteMatch(normalizedPathname);
  const contentEntryTarget =
    getBigPictureContentSidebarReturnTargetFromPathname(pathname);

  useEffect(() => {
    try {
      globalThis.window.localStorage.setItem(
        SIDEBAR_LIBRARY_FILTER_STORAGE_KEY,
        selectedLibraryFilter
      );
    } catch {
      return;
    }
  }, [selectedLibraryFilter]);

  useEffect(() => {
    if (!IS_DESKTOP) return;

    initializeBigPictureDownloadsStore();
  }, []);

  const sidebarLibrary = useMemo(() => {
    return filterSidebarLibraryGames(library, selectedLibraryFilter);
  }, [library, selectedLibraryFilter]);

  const { filteredItems, search, setSearch } = useSearch(sidebarLibrary, [
    "title",
  ]);
  let emptyLibraryMessage = "No games here";

  if (library.length === 0) {
    emptyLibraryMessage = "No games in library";
  } else if (search.trim()) {
    emptyLibraryMessage = "No games found";
  }

  const selectedFilterFocusId =
    SIDEBAR_LIBRARY_FILTER_FOCUS_IDS[selectedLibraryFilter];

  const firstFilteredGameFocusId = filteredItems[0]
    ? getBigPictureSidebarLibraryGameFocusId({
        shop: filteredItems[0].shop,
        objectId: filteredItems[0].objectId,
      })
    : null;

  const searchNavigationOverrides: FocusOverrides = {
    left: {
      type: "block",
    },
    right: contentEntryTarget,
    up: getItemFocusTarget(BIG_PICTURE_SIDEBAR_POWER_ID),
    down: getItemFocusTarget(selectedFilterFocusId),
  };

  const filterDownTarget = firstFilteredGameFocusId
    ? getItemFocusTarget(firstFilteredGameFocusId)
    : {
        type: "block" as const,
      };

  const getFilterNavigationOverrides = (
    index: number,
    focusId: string
  ): FocusOverrides => {
    const previousFilter = SIDEBAR_LIBRARY_FILTERS[index - 1];
    const nextFilter = SIDEBAR_LIBRARY_FILTERS[index + 1];

    return {
      left: previousFilter
        ? getItemFocusTarget(previousFilter.focusId)
        : {
            type: "block",
          },
      right: nextFilter
        ? getItemFocusTarget(nextFilter.focusId)
        : contentEntryTarget,
      up: getItemFocusTarget(BIG_PICTURE_SIDEBAR_LIBRARY_SEARCH_ID),
      down:
        focusId === selectedFilterFocusId
          ? filterDownTarget
          : getItemFocusTarget(selectedFilterFocusId),
    };
  };

  const getGameNavigationOverrides = (index: number): FocusOverrides => ({
    right: contentEntryTarget,
    ...(index === 0 && {
      up: getItemFocusTarget(selectedFilterFocusId),
    }),
    ...(index === filteredItems.length - 1 && {
      down: {
        type: "block" as const,
      },
    }),
  });

  return (
    <div className="library-container">
      <div className="library-container__header">
        <Input
          focusId={BIG_PICTURE_SIDEBAR_LIBRARY_SEARCH_ID}
          focusNavigationOverrides={searchNavigationOverrides}
          placeholder={t("Search")}
          iconLeft={<MagnifyingGlassIcon size={24} />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          data-sidebar-library-search="true"
        />
      </div>

      <div className="library-container__filters" aria-label={t("Library filters")}>
        {SIDEBAR_LIBRARY_FILTERS.map((filter, index) => (
          <FocusItem
            key={filter.value}
            id={filter.focusId}
            navigationOverrides={getFilterNavigationOverrides(
              index,
              filter.focusId
            )}
            actions={{ primary: () => setSelectedLibraryFilter(filter.value) }}
            asChild
          >
            <button
              type="button"
              className={`sidebar-library-filter ${
                selectedLibraryFilter === filter.value
                  ? "sidebar-library-filter--active"
                  : ""
              }`}
              aria-label={t(filter.label)}
              aria-pressed={selectedLibraryFilter === filter.value}
              onClick={() => setSelectedLibraryFilter(filter.value)}
            >
              <span className="sidebar-library-filter__icon" aria-hidden="true">
                {getSidebarLibraryFilterIcon(filter.value)}
              </span>
              <span className="sidebar-library-filter__label">
                {t(filter.label)}
              </span>
            </button>
          </FocusItem>
        ))}
      </div>

      <div className="library-container__list-focus-region">
        <VerticalFocusGroup
          regionId={BIG_PICTURE_SIDEBAR_LIBRARY_LIST_REGION_ID}
        >
          <ScrollArea>
            {filteredItems.length === 0 ? (
              <div className="library-container__empty">
                {t(emptyLibraryMessage)}
              </div>
            ) : (
              <ul className="library-list">
                {filteredItems.map((game, index) => {
                  const desktopPath = `/big-picture/game/${game.shop}/${game.objectId}`;
                  const focusId = getBigPictureSidebarLibraryGameFocusId({
                    shop: game.shop,
                    objectId: game.objectId,
                  });
                  const active =
                    normalizedPathname === desktopPath ||
                    (activeGameRoute?.shop === game.shop &&
                      activeGameRoute.objectId === game.objectId);
                  const status = getSidebarGameStatus(
                    game,
                    runningGameIds,
                    lastDownloadPacket,
                    extractionProgressByGameId
                  );

                  const openContextMenuFromRect = (
                    rect: DOMRect,
                    restoreFocusId: string = focusId
                  ) => {
                    onOpenContextMenu?.(
                      game,
                      {
                        x: rect.left + rect.width / 2,
                        y: rect.top + rect.height / 2,
                      },
                      restoreFocusId
                    );
                  };

                  return (
                    <li key={game.id} className="library-list__item">
                      <RouteAnchor
                        key={game.id}
                        label={game.title}
                        subtitle={status}
                        href={desktopPath}
                        icon={getPreferredGameAssets(game, null).iconUrl}
                        isFavorite={game.favorite}
                        active={active}
                        focusId={focusId}
                        focusNavigationOrder={index}
                        focusNavigationOverrides={getGameNavigationOverrides(
                          index
                        )}
                        focusActions={{
                          primary: null,
                          press: {
                            y: onOpenContextMenu
                              ? () => {
                                  const element =
                                    globalThis.document.getElementById(focusId);
                                  const rect =
                                    element?.getBoundingClientRect() ?? null;

                                  if (rect) {
                                    openContextMenuFromRect(rect);
                                  }
                                }
                              : undefined,
                          },
                        }}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onOpenContextMenu?.(
                            game,
                            {
                              x: event.clientX,
                              y: event.clientY,
                            },
                            focusId
                          );
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </ScrollArea>
        </VerticalFocusGroup>
      </div>
    </div>
  );
}
