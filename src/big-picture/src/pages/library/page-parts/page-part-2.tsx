import type { LibraryGame } from "@types";
import { getGameCatalogueIdentity, getLibraryOperationalGame } from "@shared";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useDeferredValue, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FolderOpen } from "@phosphor-icons/react";
import { IS_DESKTOP } from "../../../constants";
import { buildLibraryToastOptions, getBigPictureGameAchievementsPath } from "../../../helpers";
import { useBigPictureRunningGames, useBigPictureToast, useGameCollections, useLibrary, useNavigationActions } from "../../../hooks";
import { AddCustomGameModal } from "../../../components/pages/library/add-custom-game-modal";
import { isBuiltinLibraryTab, getGameCollectionIds, type LibraryViewMode, LibraryFocusGrid, LibraryFilters, LibraryFocusList, LibraryGameContextMenu, LibraryGameSettingsModal, LibraryHero, VerticalFocusGroup, LIBRARY_TAB_STORAGE_KEY, type LibrarySecondaryFilter, type LibraryFilterTab, type LibrarySortOption, useLibraryFavorite, useLibraryBacklog, useLibraryLaunchGame, useLibraryPageData, useLibraryPendingAction, EmptyState } from "../../../components";
import { ConfirmationModal, DownloadGameModal } from "../../../components/modals";
import { LIBRARY_FILTERS_SEARCH_INPUT_ID, LIBRARY_HERO_LAUNCH_BUTTON_ID, LIBRARY_HERO_OPEN_SETTINGS_BUTTON_ID, LIBRARY_PAGE_REGION_ID } from "../../../components/pages/library/navigation";
import { getFirstLibraryShelfItemId, LibraryShelves } from "../../../components/pages/library/shelves/library-shelves";
import "../page.scss";
import { getInitialLibraryFilterTab, getInitialLibraryViewMode, getInitialLibrarySortOption, getInitialLibrarySecondaryFilter, getInitialLibraryTabPreferences, DEFAULT_MENU_POSITION, LIBRARY_TAB_PREFERENCES_STORAGE_KEY } from "./page-part-1";
import type { LibraryTabPreferences, LibraryTabPreferencesMap, GameContextMenuState } from "./page-part-1";

export default function LibraryPage() {
  const { t } = useTranslation("big_picture");
  const hasMountedContentRef = useRef(false);
  const downloadModalRestoreFocusIdRef = useRef<string | null>(null);
  const settingsModalRestoreFocusIdRef = useRef<string | null>(null);
  const navigate = useNavigate();
  const { setFocus } = useNavigationActions();
  const { showSuccessToast } = useBigPictureToast();
  const { library, updateLibrary } = useLibrary();
  const {
    collections,
    hasLoadedCollections,
    hasFailedToLoadCollections,
    loadCollections,
  } = useGameCollections();
  const [selectedFilterTab, setSelectedFilterTab] = useState<LibraryFilterTab>(
    getInitialLibraryFilterTab
  );
  const defaultTabPreferencesRef = useRef<LibraryTabPreferences>({
    viewMode: getInitialLibraryViewMode(),
    sortBy: getInitialLibrarySortOption(),
    filterBy: getInitialLibrarySecondaryFilter(),
  });
  const [tabPreferences, setTabPreferences] =
    useState<LibraryTabPreferencesMap>(getInitialLibraryTabPreferences);
  const [search, setSearch] = useState("");
  const [contextMenuState, setContextMenuState] =
    useState<GameContextMenuState>({
      game: null,
      visible: false,
      position: DEFAULT_MENU_POSITION,
      restoreFocusId: null,
    });
  const { favoriteLoadingGameId, toggleFavorite } =
    useLibraryFavorite(updateLibrary);
  const { backlogLoadingGameId, toggleBacklog } =
    useLibraryBacklog(updateLibrary);
  const isSelectedFilterTabAvailable =
    isBuiltinLibraryTab(selectedFilterTab) ||
    collections.some((collection) => collection.id === selectedFilterTab);
  const activeFilterTab =
    isSelectedFilterTabAvailable || !hasFailedToLoadCollections
      ? selectedFilterTab
      : "all";
  const activeTabPrefs = tabPreferences[activeFilterTab];
  const viewMode =
    activeTabPrefs?.viewMode ?? defaultTabPreferencesRef.current.viewMode;
  const sortBy =
    activeTabPrefs?.sortBy ?? defaultTabPreferencesRef.current.sortBy;
  const filterBy =
    activeTabPrefs?.filterBy ?? defaultTabPreferencesRef.current.filterBy;

  const setViewMode = useCallback(
    (nextViewMode: LibraryViewMode) => {
      setTabPreferences((prev) => ({
        ...prev,
        [activeFilterTab]: {
          ...prev[activeFilterTab],
          viewMode: nextViewMode,
        },
      }));
    },
    [activeFilterTab]
  );

  const setSortBy = useCallback(
    (nextSortBy: LibrarySortOption) => {
      setTabPreferences((prev) => ({
        ...prev,
        [activeFilterTab]: {
          ...prev[activeFilterTab],
          sortBy: nextSortBy,
        },
      }));
    },
    [activeFilterTab]
  );

  const setFilterBy = useCallback(
    (nextFilterBy: LibrarySecondaryFilter) => {
      setTabPreferences((prev) => ({
        ...prev,
        [activeFilterTab]: {
          ...prev[activeFilterTab],
          filterBy: nextFilterBy,
        },
      }));
    },
    [activeFilterTab]
  );
  const {
    groupedLibrary,
    filteredLibrary,
    filterCounts,
    firstGridItemId,
    firstListItemId,
    lastPlayedGames,
  } = useLibraryPageData(library, activeFilterTab, search, sortBy, filterBy);

  /** Must change when sorting, secondary filter or search updates so grid/list fades. */
  const deferredSearchTransition = useDeferredValue(search);

  const firstShelfItemId =
    viewMode === "shelves"
      ? getFirstLibraryShelfItemId(filteredLibrary)
      : null;

  const firstContentItemId =
    viewMode === "shelves"
      ? firstShelfItemId
      : viewMode === "list"
        ? firstListItemId
        : firstGridItemId;
  const contentTransitionKey = `${activeFilterTab}:${viewMode}:${sortBy}:${filterBy}:${deferredSearchTransition}`;
  const previousContentTransitionKeyRef = useRef(contentTransitionKey);
  const shouldAnimateContentChange =
    hasMountedContentRef.current &&
    previousContentTransitionKeyRef.current !== contentTransitionKey;

  const refreshLibraryData = useCallback(async () => {
    await Promise.all([updateLibrary(), loadCollections()]);
    globalThis.window.dispatchEvent(new Event("library-update"));
  }, [loadCollections, updateLibrary]);

  const handleOpenGameContextMenu = useCallback(
    (
      game: LibraryGame,
      position: { x: number; y: number },
      restoreFocusId: string
    ) => {
      setContextMenuState({
        game,
        visible: true,
        position,
        restoreFocusId,
      });
    },
    []
  );

  const handleCloseGameContextMenu = useCallback(() => {
    setContextMenuState((currentState) => ({
      ...currentState,
      visible: false,
    }));
  }, []);

  const [downloadModalGame, setDownloadModalGame] =
    useState<LibraryGame | null>(null);
  const [settingsModalGame, setSettingsModalGame] =
    useState<LibraryGame | null>(null);
  const [isGameSettingsModalOpen, setIsGameSettingsModalOpen] = useState(false);

  const openDownloadModal = useCallback(
    (game: LibraryGame, restoreFocusId: string | null) => {
      downloadModalRestoreFocusIdRef.current = restoreFocusId;

      globalThis.window.requestAnimationFrame(() => {
        setDownloadModalGame(game);
      });
    },
    []
  );

  const openDownloadModalFromContextMenu = useCallback(
    (game: LibraryGame) => {
      openDownloadModal(game, contextMenuState.restoreFocusId);
    },
    [contextMenuState.restoreFocusId, openDownloadModal]
  );

  const handleHeroPrimaryAction = useLibraryLaunchGame(
    useCallback(
      (game: LibraryGame) => {
        openDownloadModal(game, LIBRARY_HERO_LAUNCH_BUTTON_ID);
      },
      [openDownloadModal]
    )
  );

  const handleCloseDownloadModal = useCallback(() => {
    const restoreFocusId = downloadModalRestoreFocusIdRef.current;

    downloadModalRestoreFocusIdRef.current = null;
    setDownloadModalGame(null);

    if (!restoreFocusId) return;

    globalThis.window.requestAnimationFrame(() => {
      setFocus(restoreFocusId);
    });
  }, [setFocus]);

  const handleOpenHeroSettings = useCallback((game: LibraryGame) => {
    settingsModalRestoreFocusIdRef.current =
      LIBRARY_HERO_OPEN_SETTINGS_BUTTON_ID;
    setSettingsModalGame(getLibraryOperationalGame(game));
    setIsGameSettingsModalOpen(true);
  }, []);

  const handleOpenGameSettingsFromContextMenu = useCallback(
    (game: LibraryGame) => {
      settingsModalRestoreFocusIdRef.current = contextMenuState.restoreFocusId;
      setSettingsModalGame(getLibraryOperationalGame(game));
      setIsGameSettingsModalOpen(true);
    },
    [contextMenuState.restoreFocusId]
  );

  const handleCloseGameSettingsModal = useCallback(() => {
    const restoreFocusId = settingsModalRestoreFocusIdRef.current;

    settingsModalRestoreFocusIdRef.current = null;
    setIsGameSettingsModalOpen(false);
    setSettingsModalGame(null);

    if (!restoreFocusId) return;

    globalThis.window.requestAnimationFrame(() => {
      setFocus(restoreFocusId);
    });
  }, [setFocus]);

  const handleLaunchOrDownload = useLibraryLaunchGame(
    useCallback(
      (game: LibraryGame) => {
        openDownloadModalFromContextMenu(game);
      },
      [openDownloadModalFromContextMenu]
    )
  );

  const runningGamesById = useBigPictureRunningGames();
  const [addCustomGameOpen, setAddCustomGameOpen] = useState(false);

  const handleCloseRunningGame = useCallback(
    async (game: LibraryGame) => {
      try {
        await globalThis.window.electron.closeGame(game.shop, game.objectId);
        showSuccessToast(`Encerrando "${game.title}"...`);
      } catch {
        // ignore
      }
    },
    [showSuccessToast]
  );

  const handleViewAchievements = useCallback(
    (game: LibraryGame) => {
      navigate(
        getBigPictureGameAchievementsPath({
          ...game,
          ...getGameCatalogueIdentity(game),
        })
      );
    },
    [navigate]
  );

  const {
    pendingAction,
    isSubmittingAction,
    requestRemoveFiles,
    requestRemoveFromLibrary,
    closePendingAction,
    confirmPendingAction,
    sourceArchiveOption,
  } = useLibraryPendingAction({
    getRestoreFocusId: useCallback(
      () => contextMenuState.restoreFocusId,
      [contextMenuState.restoreFocusId]
    ),
    onDataRefresh: refreshLibraryData,
    setFocus,
    showSuccessToast,
    buildToastOptions: buildLibraryToastOptions,
    fallbackFocusId: LIBRARY_FILTERS_SEARCH_INPUT_ID,
  });

  useEffect(() => {
    updateLibrary();

    if (!IS_DESKTOP) return;

    const unsubscribe = globalThis.window.electron.onLibraryBatchComplete(
      () => {
        updateLibrary();
      }
    );

    return () => {
      unsubscribe();
    };
  }, [updateLibrary]);

  useEffect(() => {
    try {
      globalThis.window.localStorage.setItem(
        LIBRARY_TAB_PREFERENCES_STORAGE_KEY,
        JSON.stringify(tabPreferences)
      );
    } catch {
      // Ignore storage failures and keep the in-memory per-tab preferences.
    }
  }, [tabPreferences]);

  useEffect(() => {
    try {
      globalThis.window.localStorage.setItem(
        LIBRARY_TAB_STORAGE_KEY,
        selectedFilterTab
      );
    } catch {
      return;
    }
  }, [selectedFilterTab]);

  useEffect(() => {
    if (isSelectedFilterTabAvailable) return;

    if (hasLoadedCollections) {
      setSelectedFilterTab("all");
      return;
    }

    if (!hasFailedToLoadCollections || library.length === 0) return;

    const isCollectionInLibrary = library.some((game) =>
      getGameCollectionIds(game).includes(selectedFilterTab)
    );

    if (!isCollectionInLibrary) {
      setSelectedFilterTab("all");
    }
  }, [
    hasFailedToLoadCollections,
    hasLoadedCollections,
    isSelectedFilterTabAvailable,
    library,
    selectedFilterTab,
  ]);

  useEffect(() => {
    hasMountedContentRef.current = true;
    previousContentTransitionKeyRef.current = contentTransitionKey;
  }, [contentTransitionKey]);

  if (library.length === 0 && lastPlayedGames.length === 0) {
    return (
      <section className="library-page">
        <VerticalFocusGroup regionId={LIBRARY_PAGE_REGION_ID}>
          <div className="library-page__empty">
            <p>{t("No games in library")}</p>
          </div>
        </VerticalFocusGroup>
      </section>
    );
  }

  return (
    <>
      <section className="library-page">
        <VerticalFocusGroup
          regionId={LIBRARY_PAGE_REGION_ID}
          style={{ flex: 1 }}
        >
          <LibraryHero
            onPrimaryAction={handleHeroPrimaryAction}
            onOpenSettings={handleOpenHeroSettings}
            favoriteLoadingGameId={favoriteLoadingGameId}
            backlogLoadingGameId={backlogLoadingGameId}
            lastPlayedGames={lastPlayedGames}
            onToggleFavorite={toggleFavorite}
            onToggleBacklog={toggleBacklog}
          />

          <LibraryFilters
            selectedTab={activeFilterTab}
            onSelectedTabChange={setSelectedFilterTab}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            sortBy={sortBy}
            onSortByChange={setSortBy}
            filterBy={filterBy}
            onFilterByChange={setFilterBy}
            search={search}
            onSearchChange={setSearch}
            counts={filterCounts}
            library={groupedLibrary}
            collections={collections}
            firstContentItemId={firstContentItemId}
            onAddGame={() => setAddCustomGameOpen(true)}
          />

          {filteredLibrary.length === 0 ? (
            <EmptyState
              className="library-page__empty-state"
              icon={<FolderOpen size={28} weight="bold" />}
              title={t(search ? "No results found" : "Empty collection")}
              description={t(
                search
                  ? "Try adjusting your search terms or filters."
                  : "Add games to this collection to see them here."
              )}
            />
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={contentTransitionKey}
                layout={shouldAnimateContentChange}
                className="library-page__content-transition"
                initial={
                  shouldAnimateContentChange ? { opacity: 0, y: 10 } : false
                }
                animate={{ opacity: 1, y: 0 }}
                exit={
                  shouldAnimateContentChange ? { opacity: 0, y: -6 } : undefined
                }
                transition={
                  shouldAnimateContentChange
                    ? {
                        opacity: { duration: 0.18, ease: "easeOut" },
                        y: { duration: 0.18, ease: "easeOut" },
                        layout: { duration: 0.22, ease: "easeOut" },
                      }
                    : undefined
                }
              >
                {viewMode === "shelves" ? (
                  <LibraryShelves
                    games={filteredLibrary}
                    onOpenContextMenu={handleOpenGameContextMenu}
                  />
                ) : viewMode === "list" ? (
                  <LibraryFocusList
                    games={filteredLibrary}
                    contextMenuGameId={
                      contextMenuState.visible
                        ? (contextMenuState.game?.id ?? null)
                        : null
                    }
                    onOpenContextMenu={handleOpenGameContextMenu}
                  />
                ) : (
                  <LibraryFocusGrid
                    games={filteredLibrary}
                    contextMenuGameId={
                      contextMenuState.visible
                        ? (contextMenuState.game?.id ?? null)
                        : null
                    }
                    onOpenContextMenu={handleOpenGameContextMenu}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </VerticalFocusGroup>
      </section>

      <LibraryGameContextMenu
        game={contextMenuState.game}
        visible={contextMenuState.visible}
        position={contextMenuState.position}
        restoreFocusId={contextMenuState.restoreFocusId}
        isFavoriteLoading={favoriteLoadingGameId === contextMenuState.game?.id}
        isBacklogLoading={backlogLoadingGameId === contextMenuState.game?.id}
        isRunning={
          contextMenuState.game
            ? Boolean(runningGamesById[contextMenuState.game.id])
            : false
        }
        onClose={handleCloseGameContextMenu}
        onLaunchOrDownload={handleLaunchOrDownload}
        onCloseGame={handleCloseRunningGame}
        onToggleFavorite={toggleFavorite}
        onToggleBacklog={toggleBacklog}
        onViewAchievements={handleViewAchievements}
        onOptions={handleOpenGameSettingsFromContextMenu}
        onUninstall={requestRemoveFiles}
        onRemoveFromLibrary={requestRemoveFromLibrary}
      />

      <AddCustomGameModal
        visible={addCustomGameOpen}
        onClose={() => setAddCustomGameOpen(false)}
        onAdded={refreshLibraryData}
      />

      {pendingAction ? (
        <ConfirmationModal
          visible
          title={
            pendingAction.type === "remove-files"
              ? "Remove downloaded files?"
              : "Remove from library?"
          }
          description={
            pendingAction.type === "remove-files"
              ? "This deletes the downloaded game files from disk."
              : `Remove ${pendingAction.game.title} from your library. Downloaded files will not be deleted.`
          }
          confirmLabel={
            pendingAction.type === "remove-files" ? "Remove files" : "Remove"
          }
          danger
          loading={isSubmittingAction}
          onClose={closePendingAction}
          onConfirm={confirmPendingAction}
          sourceArchiveOption={sourceArchiveOption}
        />
      ) : null}

      {downloadModalGame ? (
        <DownloadGameModal
          key={downloadModalGame.id}
          visible
          onClose={handleCloseDownloadModal}
          game={downloadModalGame}
        />
      ) : null}

      {settingsModalGame ? (
        <LibraryGameSettingsModal
          visible={isGameSettingsModalOpen}
          game={settingsModalGame}
          onClose={handleCloseGameSettingsModal}
        />
      ) : null}
    </>
  );
}
