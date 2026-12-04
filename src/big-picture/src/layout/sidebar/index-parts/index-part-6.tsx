import { useCallback, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Divider, VerticalFocusGroup } from "../../../components";
import { IS_DESKTOP } from "../../../constants";
import { useLibrary, useBigPictureRunningGames, useNavigationActions, useBigPictureToast } from "../../../hooks";
import { getBigPictureGameAchievementsPath } from "../../../helpers";
import type { LibraryGame } from "@types";
import { useNavigationSnapshot, useVirtualKeyboardStore } from "../../../stores";
import { BIG_PICTURE_SIDEBAR_REGION_ID, BIG_PICTURE_CONTENT_REGION_ID, getBigPictureContentEntryRegionIdFromPathname } from "../../navigation";
import { LibraryGameContextMenu, LibraryGameSettingsModal, useLibraryLaunchGame, useLibraryPendingAction } from "../../../components/pages/library";
import { ConfirmationModal, DownloadGameModal } from "../../../components/modals";
import "../styles.scss";
import { SIDEBAR_MENU_DEFAULT_POSITION, SidebarContainer } from "./index-part-5";
import { isFocusedNodeWithinRegion } from "./index-part-1";
import { SidebarProfile } from "./index-part-4";
import { SidebarRouter } from "./index-part-2";
import type { SidebarGameContextMenuState } from "./index-part-5";

export function Sidebar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { library, updateLibrary } = useLibrary();
  const runningGamesById = useBigPictureRunningGames();
  const { setFocusRegion } = useNavigationActions();
  const { showSuccessToast } = useBigPictureToast();
  const { currentFocusId, nodes, regions } = useNavigationSnapshot();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [restoringNotificationsFocus, setRestoringNotificationsFocus] =
    useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarFocusWithin, setSidebarFocusWithin] = useState(false);
  const [contextMenuState, setContextMenuState] =
    useState<SidebarGameContextMenuState>({
      game: null,
      visible: false,
      position: SIDEBAR_MENU_DEFAULT_POSITION,
      restoreFocusId: null,
    });
  const [favoriteLoadingGameId, setFavoriteLoadingGameId] = useState<
    string | null
  >(null);

  const {
    pendingAction,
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
    onDataRefresh: useCallback(async () => {
      await updateLibrary();
      globalThis.window.dispatchEvent(new Event("library-update"));
    }, [updateLibrary]),
    showSuccessToast,
    restoreFocusOnClose: false,
    restoreFocusOnConfirm: false,
  });

  const sidebarHasNavigationFocus = useMemo(
    () =>
      isFocusedNodeWithinRegion(
        currentFocusId,
        nodes,
        regions,
        BIG_PICTURE_SIDEBAR_REGION_ID
      ),
    [currentFocusId, nodes, regions]
  );
  const virtualKeyboardTarget = useVirtualKeyboardStore(
    (state) => state.target
  );
  const virtualKeyboardOnSidebarSearch =
    virtualKeyboardTarget?.dataset.sidebarLibrarySearch === "true";
  const sidebarForcedOpen =
    notificationsOpen ||
    restoringNotificationsFocus ||
    sidebarHasNavigationFocus ||
    contextMenuState.visible ||
    virtualKeyboardOnSidebarSearch;
  const sidebarExpanded =
    sidebarHovered || sidebarFocusWithin || sidebarForcedOpen;

  const handleOverlayPointerDown = () => {
    const activeElement = document.activeElement;

    if (
      activeElement instanceof HTMLElement &&
      activeElement.closest(".sidebar-container")
    ) {
      activeElement.blur();
    }

    setNotificationsOpen(false);
    setContextMenuState((currentState) => ({
      ...currentState,
      visible: false,
    }));

    const contentRegionId =
      getBigPictureContentEntryRegionIdFromPathname(pathname) ??
      BIG_PICTURE_CONTENT_REGION_ID;

    setFocusRegion(contentRegionId, "right", {
      preferRememberedFocus: true,
    });
  };

  const _handleOpenContextMenu = useCallback(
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
  void _handleOpenContextMenu;

  const handleCloseContextMenu = useCallback(() => {
    setContextMenuState((currentState) => ({
      ...currentState,
      visible: false,
    }));
  }, []);

  const handleToggleFavorite = useCallback(
    async (game: LibraryGame) => {
      if (!IS_DESKTOP) return;

      setFavoriteLoadingGameId(game.id);

      try {
        const toggle = game.favorite
          ? globalThis.window.electron.removeGameFromFavorites
          : globalThis.window.electron.addGameToFavorites;

        await toggle(game.shop, game.objectId);
        await updateLibrary();
        globalThis.window.dispatchEvent(new Event("library-update"));
      } finally {
        setFavoriteLoadingGameId(null);
      }
    },
    [updateLibrary]
  );

  const handleViewAchievements = useCallback(
    (game: LibraryGame) => {
      navigate(getBigPictureGameAchievementsPath(game));
    },
    [navigate]
  );

  const [downloadModalGame, setDownloadModalGame] =
    useState<LibraryGame | null>(null);

  const handleCloseDownloadModal = useCallback(() => {
    setDownloadModalGame(null);
  }, []);

  const handleLaunchOrDownload = useLibraryLaunchGame(
    useCallback((game: LibraryGame) => {
      setDownloadModalGame(game);
    }, [])
  );

  const [settingsModalGame, setSettingsModalGame] =
    useState<LibraryGame | null>(null);

  const handleOpenGameSettings = useCallback((game: LibraryGame) => {
    setSettingsModalGame(game);
  }, []);

  const handleCloseGameSettingsModal = useCallback(() => {
    setSettingsModalGame(null);
  }, []);

  return (
    <>
      <VerticalFocusGroup regionId={BIG_PICTURE_SIDEBAR_REGION_ID} asChild>
        <SidebarContainer
          forcedOpen={sidebarForcedOpen}
          onFocusWithinChange={setSidebarFocusWithin}
          onHoverChange={setSidebarHovered}
        >
          <SidebarProfile
            library={library}
            runningGamesById={runningGamesById}
            notificationsOpen={notificationsOpen}
            notificationsFocusable={sidebarExpanded}
            onNotificationsOpenChange={setNotificationsOpen}
            onNotificationsRestoringFocusChange={setRestoringNotificationsFocus}
          />
          <Divider />
          <SidebarRouter />
        </SidebarContainer>
      </VerticalFocusGroup>

      <LibraryGameContextMenu
        game={contextMenuState.game}
        visible={contextMenuState.visible}
        position={contextMenuState.position}
        restoreFocusId={contextMenuState.restoreFocusId}
        isFavoriteLoading={favoriteLoadingGameId === contextMenuState.game?.id}
        onClose={handleCloseContextMenu}
        onLaunchOrDownload={handleLaunchOrDownload}
        onToggleFavorite={handleToggleFavorite}
        onViewAchievements={handleViewAchievements}
        onOptions={handleOpenGameSettings}
        onUninstall={requestRemoveFiles}
        onRemoveFromLibrary={requestRemoveFromLibrary}
      />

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
          visible
          game={settingsModalGame}
          onClose={handleCloseGameSettingsModal}
        />
      ) : null}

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
              ? `Remove downloaded files for ${pendingAction.game.title}?`
              : `Remove ${pendingAction.game.title} from library?`
          }
          confirmLabel="Remove"
          danger
          onClose={closePendingAction}
          onConfirm={confirmPendingAction}
          sourceArchiveOption={sourceArchiveOption}
        />
      ) : null}

      <div className="sidebar-spacer" />
      <div
        className="sidebar-drawer-overlay"
        onPointerDown={handleOverlayPointerDown}
      />
    </>
  );
}
