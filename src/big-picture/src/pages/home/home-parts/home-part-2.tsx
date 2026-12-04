import type { LibraryGame, ShopAssets } from "@types";
import { findLibraryGamePresentation } from "@shared";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { logger } from "@renderer/logger";
import { HomePageHero } from "../hero";
import { useFeaturedGame } from "../hero/use-featured-game";
import { useClassicHomeFeeds } from "../use-classic-home-feeds";
import { getHomeFeedGameItemId, HOME_DODI_REPACKS_REGION_ID, HOME_EPIC_FREE_REGION_ID, HOME_HERO_ACTIONS_REGION_ID, HOME_PAGE_REGION_ID, HOME_SKIDROW_TRENDING_REGION_ID, HOME_STEAM_COMING_SOON_REGION_ID, HOME_STEAM_FEATURED_REGION_ID, HOME_STEAM_NEW_RELEASES_REGION_ID, HOME_STEAM_TOP_SELLERS_REGION_ID } from "../navigation";
import { buildLibraryToastOptions, cancelNavigationAutoScrollForElement, getBigPictureGameAchievementsPath, getBigPictureGameDetailsPath, getItemFocusTarget } from "../../../helpers";
import { BIG_PICTURE_HEADER_REGION_ID, BIG_PICTURE_SIDEBAR_ITEM_IDS } from "../../../layout";
import { ContextMenu, FocusCarousel, VerticalFocusGroup } from "../../../components";
import { ConfirmationModal, DownloadGameModal } from "../../../components/modals";
import { buildCatalogGameContextMenuItems, buildLibraryGameContextMenuItems, LibraryGameSettingsModal, useLibraryBacklog, useLibraryFavorite, useLibraryLaunchGame, useLibraryPendingAction } from "../../../components/pages/library";
import { IS_DESKTOP } from "../../../constants";
import { useBigPictureToast, useGameCollections, useLibrary, useNavigationActions } from "../../../hooks";
import type { FocusOverrideTarget, FocusOverrides } from "../../../services";
import "../page.scss";
import { DEFAULT_MENU_POSITION, HOME_SECTION_ORDER } from "./home-part-1";
import type { DownloadModalGame, HomeCatalogMenuState, HomeSectionId } from "./home-part-1";

export default function Home() {
  const navigate = useNavigate();
  const { setFocus } = useNavigationActions();
  const { showSuccessToast } = useBigPictureToast();
  const { t } = useTranslation("big_picture");
  const { library, updateLibrary } = useLibrary();
  const { loadCollections } = useGameCollections();

  const refreshLibraryData = useCallback(async () => {
    await Promise.all([updateLibrary(), loadCollections()]);
    globalThis.window.dispatchEvent(new Event("library-update"));
  }, [loadCollections, updateLibrary]);

  const { favoriteLoadingGameId, toggleFavorite } =
    useLibraryFavorite(updateLibrary);
  const { backlogLoadingGameId, toggleBacklog } =
    useLibraryBacklog(updateLibrary);

  const [downloadModalGame, setDownloadModalGame] =
    useState<DownloadModalGame | null>(null);
  const [settingsModalGame, setSettingsModalGame] =
    useState<LibraryGame | null>(null);
  const [menuState, setMenuState] = useState<HomeCatalogMenuState>({
    catalogGame: null,
    visible: false,
    position: DEFAULT_MENU_POSITION,
    restoreFocusId: null,
  });
  const pageRef = useRef<HTMLElement | null>(null);
  const downloadModalRestoreFocusIdRef = useRef<string | null>(null);
  const settingsModalRestoreFocusIdRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    cancelNavigationAutoScrollForElement(page);
    page.scrollTop = 0;
  }, []);

  const handleCloseDownloadModal = useCallback(() => {
    const restoreFocusId = downloadModalRestoreFocusIdRef.current;

    downloadModalRestoreFocusIdRef.current = null;
    setDownloadModalGame(null);

    if (!restoreFocusId) return;

    globalThis.window.requestAnimationFrame(() => {
      setFocus(restoreFocusId);
    });
  }, [setFocus]);

  const handleOpenGameSettingsFromMenu = useCallback(
    (game: LibraryGame) => {
      settingsModalRestoreFocusIdRef.current = menuState.restoreFocusId;
      setSettingsModalGame(game);
    },
    [menuState.restoreFocusId]
  );

  const handleCloseGameSettingsModal = useCallback(() => {
    const restoreFocusId = settingsModalRestoreFocusIdRef.current;

    settingsModalRestoreFocusIdRef.current = null;
    setSettingsModalGame(null);

    if (!restoreFocusId) return;

    globalThis.window.requestAnimationFrame(() => {
      setFocus(restoreFocusId);
    });
  }, [setFocus]);

  const {
    pendingAction,
    isSubmittingAction,
    requestRemoveFiles: handleRequestRemoveFilesFromMenu,
    requestRemoveFromLibrary: handleRequestRemoveFromLibraryFromMenu,
    closePendingAction,
    confirmPendingAction,
    sourceArchiveOption,
  } = useLibraryPendingAction({
    getRestoreFocusId: useCallback(
      () => menuState.restoreFocusId,
      [menuState.restoreFocusId]
    ),
    onDataRefresh: refreshLibraryData,
    setFocus,
    showSuccessToast,
    buildToastOptions: buildLibraryToastOptions,
  });

  const [addingCatalogKey, setAddingCatalogKey] = useState<string | null>(null);

  const openDownloadModalFromContextMenu = useCallback(
    (game: DownloadModalGame) => {
      const restoreFocusId = menuState.restoreFocusId;
      downloadModalRestoreFocusIdRef.current = restoreFocusId;

      globalThis.window.requestAnimationFrame(() => {
        setDownloadModalGame(game);
      });
    },
    [menuState.restoreFocusId]
  );

  const handleLaunchFromMenu = useLibraryLaunchGame(
    useCallback(
      (game: LibraryGame) => {
        openDownloadModalFromContextMenu(game);
      },
      [openDownloadModalFromContextMenu]
    )
  );

  const closeCatalogMenu = useCallback(() => {
    setMenuState((current) => ({
      ...current,
      visible: false,
    }));
  }, []);

  const openCatalogMenu = useCallback(
    (
      catalogGame: ShopAssets,
      position: { x: number; y: number },
      restoreFocusId: string
    ) => {
      setMenuState({
        catalogGame,
        visible: true,
        position,
        restoreFocusId,
      });
    },
    []
  );

  const handleAddCatalogGameToLibrary = useCallback(async () => {
    const target = menuState.catalogGame;

    if (!target || !IS_DESKTOP || target.shop === "custom") return;

    const key = `${target.shop}:${target.objectId}`;
    setAddingCatalogKey(key);

    try {
      await globalThis.window.electron.addGameToLibrary(
        target.shop,
        target.objectId,
        target.title
      );
      await refreshLibraryData();

      const { title, ...toastOptions } = await buildLibraryToastOptions(
        target,
        "added"
      );
      showSuccessToast(title, toastOptions);
    } finally {
      setAddingCatalogKey(null);
    }
  }, [menuState.catalogGame, refreshLibraryData, showSuccessToast]);

  const handleToggleCatalogBacklog = useCallback(async () => {
    const target = menuState.catalogGame;
    if (!target || !IS_DESKTOP) return;

    const key = `${target.shop}:${target.objectId}`;
    setAddingCatalogKey(key);

    try {
      await globalThis.window.electron.addGameToLibrary(
        target.shop,
        target.objectId,
        target.title
      );
      await globalThis.window.electron.addGameToBacklog(
        target.shop,
        target.objectId
      );
      await refreshLibraryData();
      showSuccessToast("Adicionado ao Backlog", {
        message: `${target.title} foi marcado para jogar futuramente.`,
      });
    } finally {
      setAddingCatalogKey(null);
    }
  }, [menuState.catalogGame, refreshLibraryData, showSuccessToast]);

  const handleOpenCatalogDownloadOptions = useCallback(() => {
    const target = menuState.catalogGame;

    if (!target) return;

    openDownloadModalFromContextMenu(target);
  }, [menuState.catalogGame, openDownloadModalFromContextMenu]);

  const handleCatalogViewAchievementsFromMenu = useCallback(() => {
    const target = menuState.catalogGame;

    if (!target) return;

    navigate(getBigPictureGameAchievementsPath(target));
  }, [menuState.catalogGame, navigate]);

  const handleCatalogShareFromMenu = useCallback(async () => {
    const target = menuState.catalogGame;

    if (!target) return;

    const electron = globalThis.window.electron as {
      openExternal?: (src: string) => Promise<void>;
    };

    if (
      target.shop === "steam" &&
      typeof electron.openExternal === "function"
    ) {
      await electron.openExternal(
        `https://store.steampowered.com/app/${target.objectId}/`
      );

      return;
    }

    logger.log("Big Picture catalog context menu share", {
      objectId: target.objectId,
      shop: target.shop,
    });
  }, [menuState.catalogGame]);

  const libraryGameForOpenMenu = useMemo(() => {
    const target = menuState.catalogGame;

    if (!target) return undefined;

    return findLibraryGamePresentation(library, target);
  }, [library, menuState.catalogGame]);

  const menuItems = useMemo(() => {
    if (!menuState.visible || !menuState.catalogGame) return [];

    const target = menuState.catalogGame;

    if (libraryGameForOpenMenu) {
      const game = libraryGameForOpenMenu;

      return buildLibraryGameContextMenuItems(
        game,
        {
          onLaunchOrDownload: handleLaunchFromMenu,
          onToggleFavorite: toggleFavorite,
          onToggleBacklog: toggleBacklog,
          isBacklogLoading: backlogLoadingGameId === game.id,
          onViewAchievements: handleCatalogViewAchievementsFromMenu,
          onOptions: handleOpenGameSettingsFromMenu,
          onUninstall: handleRequestRemoveFilesFromMenu,
          onRemoveFromLibrary: handleRequestRemoveFromLibraryFromMenu,
        },
        favoriteLoadingGameId === game.id,
        t
      );
    }

    const catalogKey = `${target.shop}:${target.objectId}`;
    const canAddToLibrary = IS_DESKTOP && target.shop !== "custom";

    return buildCatalogGameContextMenuItems(target, {
      canAddToLibrary,
      isAddingToLibrary: addingCatalogKey === catalogKey,
      isInBacklog: false,
      isBacklogLoading: addingCatalogKey === catalogKey,
      onOpenDownloadOptions: handleOpenCatalogDownloadOptions,
      onAddToLibrary: handleAddCatalogGameToLibrary,
      onToggleBacklog: canAddToLibrary ? handleToggleCatalogBacklog : undefined,
      onShare: handleCatalogShareFromMenu,
      onViewAchievements: handleCatalogViewAchievementsFromMenu,
    });
  }, [
    addingCatalogKey,
    backlogLoadingGameId,
    favoriteLoadingGameId,
    t,
    handleAddCatalogGameToLibrary,
    handleToggleCatalogBacklog,
    handleOpenCatalogDownloadOptions,
    handleCatalogShareFromMenu,
    handleCatalogViewAchievementsFromMenu,
    handleLaunchFromMenu,
    handleOpenGameSettingsFromMenu,
    handleRequestRemoveFilesFromMenu,
    handleRequestRemoveFromLibraryFromMenu,
    libraryGameForOpenMenu,
    menuState.catalogGame,
    menuState.visible,
    toggleBacklog,
    toggleFavorite,
  ]);

  const { featuredGame } = useFeaturedGame();
  const { feeds: classicFeeds } = useClassicHomeFeeds();

  useEffect(() => {
    void updateLibrary();
  }, [updateLibrary]);

  const hasHero = true;

  const homeSectionRegionIdById: Record<
    Exclude<HomeSectionId, "hero">,
    string
  > = {
    steam_featured: HOME_STEAM_FEATURED_REGION_ID,
    steam_new_releases: HOME_STEAM_NEW_RELEASES_REGION_ID,
    steam_top_sellers: HOME_STEAM_TOP_SELLERS_REGION_ID,
    steam_coming_soon: HOME_STEAM_COMING_SOON_REGION_ID,
    epic_free: HOME_EPIC_FREE_REGION_ID,
    steam_concurrent_players: `${HOME_SKIDROW_TRENDING_REGION_ID}-concurrent`,
    steam_most_played: `${HOME_SKIDROW_TRENDING_REGION_ID}-most-played`,
    dodi: HOME_DODI_REPACKS_REGION_ID,
  };

  const availableSections = HOME_SECTION_ORDER.filter((sectionId) => {
    switch (sectionId) {
      case "hero":
        return hasHero;
      case "steam_featured":
        return classicFeeds.steamFeatured.length > 0;
      case "steam_new_releases":
        return classicFeeds.steamNewReleases.length > 0;
      case "steam_top_sellers":
        return classicFeeds.steamTopSellers.length > 0;
      case "steam_coming_soon":
        return classicFeeds.steamComingSoon.length > 0;
      case "epic_free":
        return classicFeeds.epicFree.length > 0;
      case "steam_concurrent_players":
        return classicFeeds.steamConcurrentPlayers.length > 0;
      case "steam_most_played":
        return classicFeeds.steamMostPlayed.length > 0;
      case "dodi":
        return classicFeeds.dodiRepacks.length > 0;
    }
  });

  const getRegionTarget = (
    sectionId: Exclude<HomeSectionId, "hero"> | undefined,
    entryDirection: "right" | "down" = "right"
  ): FocusOverrideTarget | undefined => {
    if (!sectionId) return undefined;

    return {
      type: "region",
      regionId: homeSectionRegionIdById[sectionId],
      entryDirection,
    };
  };

  const getFirstContentRegionBelowHero = () => {
    const nextSectionId = availableSections.find((sectionId) => {
      return sectionId !== "hero";
    });

    return getRegionTarget(nextSectionId);
  };

  const getNextRegionBelow = (sectionId: Exclude<HomeSectionId, "hero">) => {
    const currentIndex = availableSections.indexOf(sectionId);

    if (currentIndex === -1) return undefined;

    const nextSectionId = availableSections[currentIndex + 1];

    if (!nextSectionId || nextSectionId === "hero") return undefined;

    return getRegionTarget(nextSectionId);
  };

  const getPreviousRegionAbove = (
    sectionId: Exclude<HomeSectionId, "hero">
  ): { type: "region"; regionId: string; entryDirection: "right" | "down" } => {
    const currentIndex = availableSections.indexOf(sectionId);
    const previousSectionId =
      currentIndex > 0 ? availableSections[currentIndex - 1] : "hero";

    if (previousSectionId === "hero") {
      if (hasHero) {
        return {
          type: "region",
          regionId: HOME_HERO_ACTIONS_REGION_ID,
          entryDirection: "right",
        };
      }
      return {
        type: "region",
        regionId: BIG_PICTURE_HEADER_REGION_ID,
        entryDirection: "down",
      };
    }

    const target = getRegionTarget(previousSectionId);
    if (target && target.type === "region") {
      return {
        type: "region",
        regionId: target.regionId,
        entryDirection: "right",
      };
    }

    return {
      type: "region",
      regionId: BIG_PICTURE_HEADER_REGION_ID,
      entryDirection: "down",
    };
  };

  const heroDownNavigationTarget = getFirstContentRegionBelowHero();
  const heroUpNavigationTarget: FocusOverrideTarget = {
    type: "region",
    regionId: BIG_PICTURE_HEADER_REGION_ID,
    entryDirection: "down",
  };

  const getSectionCarouselNavigationOverrides = (
    sectionId: Exclude<HomeSectionId, "hero">,
    index: number,
    total: number
  ): FocusOverrides => ({
    ...(index === 0
      ? {
          left: getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS.home),
        }
      : {}),
    ...(index === total - 1
      ? {
          right: {
            type: "block",
          },
        }
      : {}),
    up: {
      ...getPreviousRegionAbove(sectionId),
    },
    ...(getNextRegionBelow(sectionId)
      ? {
          down: getNextRegionBelow(sectionId),
        }
      : {}),
  });

  const classicCarouselDefinitions: Array<{
    sectionId: Exclude<HomeSectionId, "hero">;
    title: string;
    cardVariant: "vertical" | "horizontal";
    games: ShopAssets[];
    regionId: string;
  }> = [
    {
      sectionId: "steam_featured",
      title: "Destaques",
      cardVariant: "horizontal",
      games: classicFeeds.steamFeatured,
      regionId: HOME_STEAM_FEATURED_REGION_ID,
    },
    {
      sectionId: "steam_new_releases",
      title: "Lançamentos",
      cardVariant: "vertical",
      games: classicFeeds.steamNewReleases,
      regionId: HOME_STEAM_NEW_RELEASES_REGION_ID,
    },
    {
      sectionId: "steam_top_sellers",
      title: "Mais Vendidos",
      cardVariant: "vertical",
      games: classicFeeds.steamTopSellers,
      regionId: HOME_STEAM_TOP_SELLERS_REGION_ID,
    },
    {
      sectionId: "steam_coming_soon",
      title: "Mais Aguardados",
      cardVariant: "horizontal",
      games: classicFeeds.steamComingSoon,
      regionId: HOME_STEAM_COMING_SOON_REGION_ID,
    },
    {
      sectionId: "epic_free",
      title: "Grátis Epic",
      cardVariant: "horizontal",
      games: classicFeeds.epicFree,
      regionId: HOME_EPIC_FREE_REGION_ID,
    },
    {
      sectionId: "steam_concurrent_players",
      title: "Em Alta Agora (Mais Jogados)",
      cardVariant: "horizontal",
      games: classicFeeds.steamConcurrentPlayers,
      regionId: `${HOME_SKIDROW_TRENDING_REGION_ID}-concurrent`,
    },
    {
      sectionId: "steam_most_played",
      title: "Mais Populares (Top Played)",
      cardVariant: "horizontal",
      games: classicFeeds.steamMostPlayed,
      regionId: `${HOME_SKIDROW_TRENDING_REGION_ID}-most-played`,
    },
    {
      sectionId: "dodi",
      title: "Community Releases",
      cardVariant: "vertical",
      games: classicFeeds.dodiRepacks,
      regionId: HOME_DODI_REPACKS_REGION_ID,
    },
  ];

  return (
    <VerticalFocusGroup regionId={HOME_PAGE_REGION_ID} asChild>
      <section ref={pageRef} className="home-page">
        <HomePageHero
          featuredGame={featuredGame}
          downNavigationTarget={heroDownNavigationTarget}
          upNavigationTarget={heroUpNavigationTarget}
        />
        {classicCarouselDefinitions.map((feed) =>
          feed.games.length > 0 ? (
            <FocusCarousel
              key={feed.sectionId}
              title={feed.title}
              cardVariant={feed.cardVariant}
              games={feed.games}
              regionId={feed.regionId}
              getItemId={(game) => getHomeFeedGameItemId(feed.sectionId, game)}
              getItemNavigationOverrides={(_game, index, games) =>
                getSectionCarouselNavigationOverrides(
                  feed.sectionId,
                  index,
                  games.length
                )
              }
              onCarouselItemOpenContextMenu={openCatalogMenu}
              onItemActivate={(game) => {
                if (feed.sectionId === "epic_free") {
                  const storeUrl = classicFeeds.epicFreeUrls[game.objectId];
                  if (storeUrl && window.electron?.claimEpicFreeGame) {
                    void window.electron.claimEpicFreeGame(storeUrl, game.title);
                    return;
                  }
                }
                navigate(getBigPictureGameDetailsPath(game));
              }}
              showRightFade
            />
          ) : null
        )}

        <ContextMenu
          ariaLabel="Game context menu"
          items={menuItems}
          position={menuState.position}
          restoreFocusId={menuState.restoreFocusId}
          visible={
            Boolean(menuState.visible && menuState.catalogGame !== null) &&
            menuItems.length > 0
          }
          onClose={closeCatalogMenu}
        />

        {downloadModalGame ? (
          <DownloadGameModal
            key={`${downloadModalGame.shop}:${downloadModalGame.objectId}`}
            visible
            onClose={handleCloseDownloadModal}
            game={downloadModalGame}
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

        {settingsModalGame ? (
          <LibraryGameSettingsModal
            visible
            game={settingsModalGame}
            onClose={handleCloseGameSettingsModal}
          />
        ) : null}
      </section>
    </VerticalFocusGroup>
  );
}
