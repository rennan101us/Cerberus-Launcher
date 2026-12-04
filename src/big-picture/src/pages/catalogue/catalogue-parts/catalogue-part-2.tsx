import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { GameShop, ShopAssets } from "@types";
import { findLibraryGamePresentation } from "@shared";
import { ContextMenu, HorizontalFocusGroup } from "../../../components";
import { buildCatalogGameContextMenuItems, buildLibraryGameContextMenuItems, useLibraryBacklog, useLibraryFavorite, useLibraryLaunchGame } from "../../../components/pages/library";
import { IS_DESKTOP } from "../../../constants";
import { cancelNavigationAutoScrollForElement, getBigPictureGameAchievementsPath, getBigPictureGameDetailsPath } from "../../../helpers";
import { useBigPictureToast, useHeaderTitle, useLibrary, useNavigationScreenActions } from "../../../hooks";
import { CATALOGUE_PAGE_REGION_ID } from "../navigation";
import { CatalogueGrid } from "../grid";
import type { CatalogueContextMenuTarget } from "../card-shell";
import { CatalogueHeader } from "../header";
import { CatalogueFiltersModal } from "../filters-modal";
import { useCatalogueData } from "../use-catalogue-data";
import { NavigationAudioService } from "../../../services";
import { MacNativeBigPictureView } from "../mac-native-view";
import { PcPortBigPictureView } from "../pc-port-view";
import { SwitchBigPictureView } from "../switch-view";
import { BloodWineToolsBigPictureView } from "../blood-wine-tools-view";
import "../page.scss";
import { POINTER_SCROLL_SUPPRESSION_DURATION_MS } from "./catalogue-part-1";
import type { BigPictureCatalogueTab } from "./catalogue-part-1";

export default function Catalogue() {
  useHeaderTitle("Catalogue");
  const navigate = useNavigate();
  const { library, updateLibrary } = useLibrary();
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const { favoriteLoadingGameId, toggleFavorite } =
    useLibraryFavorite(updateLibrary);
  const { backlogLoadingGameId, toggleBacklog } =
    useLibraryBacklog(updateLibrary);
  const launchGame = useLibraryLaunchGame((game) =>
    navigate(
      getBigPictureGameDetailsPath({
        shop: game.shop,
        objectId: game.objectId,
        title: game.title,
      })
    )
  );
  const [addingCatalogKey, setAddingCatalogKey] = useState<string | null>(null);
  const [contextMenuState, setContextMenuState] = useState<{
    target: CatalogueContextMenuTarget | null;
    visible: boolean;
    position: { x: number; y: number };
    restoreFocusId: string | null;
  }>({
    target: null,
    visible: false,
    position: { x: 0, y: 0 },
    restoreFocusId: null,
  });

  const handleOpenContextMenu = useCallback(
    (
      target: CatalogueContextMenuTarget,
      position: { x: number; y: number },
      restoreFocusId: string
    ) => {
      setContextMenuState({
        target,
        visible: true,
        position,
        restoreFocusId,
      });
    },
    []
  );

  const handleCloseContextMenu = useCallback(() => {
    setContextMenuState((prev) => ({ ...prev, visible: false }));
  }, []);

  const libraryGameForMenu = useMemo(() => {
    const target = contextMenuState.target;
    if (!target) return undefined;
    return findLibraryGamePresentation(library, {
      shop: target.shop as GameShop,
      objectId: target.objectId,
    });
  }, [contextMenuState.target, library]);

  const handleAddTargetToLibrary = useCallback(async () => {
    const target = contextMenuState.target;
    if (!target || !IS_DESKTOP) return;
    const key = `${target.shop}:${target.objectId}`;
    setAddingCatalogKey(key);
    try {
      await globalThis.window.electron.addGameToLibrary(
        target.shop as GameShop,
        target.objectId,
        target.title
      );
      await updateLibrary();
      globalThis.window.dispatchEvent(new Event("library-update"));
      showSuccessToast("Adicionado à Biblioteca", {
        message: `${target.title} foi adicionado à sua biblioteca.`,
      });
    } catch {
      showErrorToast("Erro ao adicionar", {
        message: `Não foi possível adicionar ${target.title}.`,
      });
    } finally {
      setAddingCatalogKey(null);
    }
  }, [contextMenuState.target, showErrorToast, showSuccessToast, updateLibrary]);

  const handleAddTargetToBacklog = useCallback(async () => {
    const target = contextMenuState.target;
    if (!target || !IS_DESKTOP) return;
    const key = `${target.shop}:${target.objectId}`;
    setAddingCatalogKey(key);
    try {
      await globalThis.window.electron.addGameToLibrary(
        target.shop as GameShop,
        target.objectId,
        target.title
      );
      await globalThis.window.electron.addGameToBacklog(
        target.shop as GameShop,
        target.objectId
      );
      await updateLibrary();
      globalThis.window.dispatchEvent(new Event("library-update"));
      showSuccessToast("Adicionado ao Backlog", {
        message: `${target.title} foi marcado para jogar futuramente.`,
      });
    } catch {
      showErrorToast("Erro ao atualizar Backlog", {
        message: `Não foi possível atualizar ${target.title} agora.`,
      });
    } finally {
      setAddingCatalogKey(null);
    }
  }, [contextMenuState.target, showErrorToast, showSuccessToast, updateLibrary]);

  const catalogueMenuItems = useMemo(() => {
    const target = contextMenuState.target;
    if (!contextMenuState.visible || !target) return [];

    if (libraryGameForMenu) {
      return buildLibraryGameContextMenuItems(
        libraryGameForMenu,
        {
          onLaunchOrDownload: (game) => void launchGame(game),
          onToggleFavorite: toggleFavorite,
          onToggleBacklog: toggleBacklog,
          isBacklogLoading: backlogLoadingGameId === libraryGameForMenu.id,
        },
        favoriteLoadingGameId === libraryGameForMenu.id
      );
    }

    const catalogKey = `${target.shop}:${target.objectId}`;
    const canAddToLibrary = IS_DESKTOP && target.shop !== "custom";

    return buildCatalogGameContextMenuItems(target as unknown as ShopAssets, {
      canAddToLibrary,
      isAddingToLibrary: addingCatalogKey === catalogKey,
      isInBacklog: false,
      isBacklogLoading: addingCatalogKey === catalogKey,
      onOpenDownloadOptions: () =>
        navigate(
          getBigPictureGameDetailsPath({
            shop: target.shop as GameShop,
            objectId: target.objectId,
            title: target.title,
          })
        ),
      onAddToLibrary: handleAddTargetToLibrary,
      onToggleBacklog: canAddToLibrary ? handleAddTargetToBacklog : undefined,
      onViewAchievements: () =>
        navigate(
          getBigPictureGameAchievementsPath({
            shop: target.shop as GameShop,
            objectId: target.objectId,
          })
        ),
      onShare: () => {
        if (target.shop === "steam") {
          void globalThis.window.electron?.openExternal?.(
            `https://store.steampowered.com/app/${target.objectId}/`
          );
        }
      },
    });
  }, [
    addingCatalogKey,
    backlogLoadingGameId,
    contextMenuState.target,
    contextMenuState.visible,
    favoriteLoadingGameId,
    handleAddTargetToBacklog,
    handleAddTargetToLibrary,
    launchGame,
    libraryGameForMenu,
    navigate,
    toggleBacklog,
    toggleFavorite,
  ]);

  const pageRef = useRef<HTMLElement | null>(null);
  const pointerScrollSuppressionTimeoutRef = useRef<ReturnType<
    typeof globalThis.setTimeout
  > | null>(null);
  const isPointerScrollSuppressedRef = useRef(false);
  const isLoadingMoreRef = useRef(false);
  const restorePointerScrollTopRef = useRef<number | null>(null);
  const wasLoadingMoreRef = useRef(false);
  const [isFiltersModalOpen, setIsFiltersModalOpen] = useState(false);
  const [hasActivePcPortSource, setHasActivePcPortSource] = useState(false);
  const [activeCatalogueTab, setActiveCatalogueTab] =
    useState<BigPictureCatalogueTab>(() => {
      try {
        const saved = localStorage.getItem("cerberus:big-picture:catalogue-tab");
        if (
          saved === "games" ||
          saved === "pc-port" ||
          saved === "mac-native" ||
          saved === "switch1" ||
          saved === "switch2" ||
          saved === "crossover-tools"
        ) {
          return saved;
        }
      } catch {
        // ignore
      }
      return "games";
    });

  const [orientationByTab, setOrientationByTab] = useState<
    Partial<Record<BigPictureCatalogueTab, "horizontal" | "vertical">>
  >({});
  const orientationKey = `cerberus:big-picture:catalogue-card-orientation:${activeCatalogueTab}`;
  let cardOrientation = orientationByTab[activeCatalogueTab];
  if (!cardOrientation) {
    try {
      const saved = localStorage.getItem(orientationKey) ??
        localStorage.getItem("cerberus:big-picture:catalogue-card-orientation");
      cardOrientation = saved === "vertical" ? "vertical" : "horizontal";
    } catch {
      cardOrientation = "horizontal";
    }
  }
  const handleToggleCardOrientation = () => {
    const next = cardOrientation === "horizontal" ? "vertical" : "horizontal";
    setOrientationByTab((orientations) => ({ ...orientations, [activeCatalogueTab]: next }));
    try {
      localStorage.setItem(orientationKey, next);
    } catch {
      // The current choice still applies if storage is unavailable.
    }
  };

  useEffect(() => {
    let cancelled = false;
    window.electron
      ?.getPcPortCatalogue?.()
      .then((res) => {
        if (!cancelled) {
          const active = Boolean(res?.hasActiveSource);
          setHasActivePcPortSource(active);
          if (!active && activeCatalogueTab === "pc-port") {
            setActiveCatalogueTab("games");
          }
        }
      })
      .catch(() => {
        if (!cancelled) setHasActivePcPortSource(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCatalogueTab]);

  const handleCatalogueTabChange = useCallback((next: BigPictureCatalogueTab) => {
    setActiveCatalogueTab(next);
    try {
      localStorage.setItem("cerberus:big-picture:catalogue-tab", next);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const hashQuery = window.location.hash.split("?")[1] || "";
    const params = new URLSearchParams(hashQuery);
    if (params.get("title")?.trim()) {
      setActiveCatalogueTab("games");
    }
  }, [window.location.hash]);

  const {
    mode,
    filterTypes,
    values,
    updateSearchParams,
    catalogueData,
    search,
    pageSize,
    hasNextPage,
    loadMore,
  } = useCatalogueData();

  useEffect(() => {
    isLoadingMoreRef.current = search.isLoadingMore;
  }, [search.isLoadingMore]);

  const schedulePointerScrollSuppressionRelease = useCallback(() => {
    if (pointerScrollSuppressionTimeoutRef.current !== null) {
      globalThis.clearTimeout(pointerScrollSuppressionTimeoutRef.current);
    }

    pointerScrollSuppressionTimeoutRef.current = globalThis.setTimeout(() => {
      pointerScrollSuppressionTimeoutRef.current = null;

      if (isLoadingMoreRef.current) {
        schedulePointerScrollSuppressionRelease();
        return;
      }

      isPointerScrollSuppressedRef.current = false;
      pageRef.current?.removeAttribute("data-suppress-navigation-autoscroll");
    }, POINTER_SCROLL_SUPPRESSION_DURATION_MS);
  }, []);

  const handlePointerScrollStart = useCallback(() => {
    cancelNavigationAutoScrollForElement(pageRef.current);
    isPointerScrollSuppressedRef.current = true;
    pageRef.current?.setAttribute(
      "data-suppress-navigation-autoscroll",
      "true"
    );
    schedulePointerScrollSuppressionRelease();
  }, [schedulePointerScrollSuppressionRelease]);

  const handleScroll = useCallback(() => {
    if (!isPointerScrollSuppressedRef.current) return;

    cancelNavigationAutoScrollForElement(pageRef.current);
    schedulePointerScrollSuppressionRelease();
  }, [schedulePointerScrollSuppressionRelease]);

  const handleLoadMore = useCallback(() => {
    if (isPointerScrollSuppressedRef.current) {
      restorePointerScrollTopRef.current = pageRef.current?.scrollTop ?? null;
      pageRef.current?.setAttribute(
        "data-suppress-navigation-autoscroll",
        "true"
      );
    }

    loadMore();
  }, [loadMore]);

  const openFiltersModal = useCallback(() => {
    if (isFiltersModalOpen) return;

    NavigationAudioService.getInstance().play("select");
    setIsFiltersModalOpen(true);
  }, [isFiltersModalOpen]);

  useEffect(() => {
    restorePointerScrollTopRef.current = null;
    wasLoadingMoreRef.current = false;
    isPointerScrollSuppressedRef.current = false;

    if (pointerScrollSuppressionTimeoutRef.current !== null) {
      globalThis.clearTimeout(pointerScrollSuppressionTimeoutRef.current);
      pointerScrollSuppressionTimeoutRef.current = null;
    }

    cancelNavigationAutoScrollForElement(pageRef.current);
    pageRef.current?.removeAttribute("data-suppress-navigation-autoscroll");

    if (pageRef.current) {
      pageRef.current.scrollTop = 0;
    }
  }, [search.key]);

  useEffect(() => {
    if (!search.isLoadingMore || !isPointerScrollSuppressedRef.current) return;

    restorePointerScrollTopRef.current =
      restorePointerScrollTopRef.current ?? pageRef.current?.scrollTop ?? null;
    pageRef.current?.setAttribute(
      "data-suppress-navigation-autoscroll",
      "true"
    );
    schedulePointerScrollSuppressionRelease();
  }, [schedulePointerScrollSuppressionRelease, search.isLoadingMore]);

  useEffect(() => {
    if (search.isLoadingMore) {
      wasLoadingMoreRef.current = true;
      return;
    }

    if (!wasLoadingMoreRef.current) return;

    wasLoadingMoreRef.current = false;

    const restoreScrollTop = restorePointerScrollTopRef.current;
    restorePointerScrollTopRef.current = null;

    if (restoreScrollTop === null || !isPointerScrollSuppressedRef.current) {
      return;
    }

    pageRef.current?.setAttribute(
      "data-suppress-navigation-autoscroll",
      "true"
    );

    const animationFrameId = globalThis.requestAnimationFrame(() => {
      if (pageRef.current) {
        pageRef.current.scrollTop = restoreScrollTop;
      }

      schedulePointerScrollSuppressionRelease();
    });

    return () => globalThis.cancelAnimationFrame(animationFrameId);
  }, [schedulePointerScrollSuppressionRelease, search.isLoadingMore]);

  useEffect(() => {
    return () => {
      if (pointerScrollSuppressionTimeoutRef.current !== null) {
        globalThis.clearTimeout(pointerScrollSuppressionTimeoutRef.current);
      }
    };
  }, []);

  useNavigationScreenActions(
    isFiltersModalOpen
      ? {}
      : {
          press: {
            y: openFiltersModal,
          },
        }
  );

  return (
    <HorizontalFocusGroup regionId={CATALOGUE_PAGE_REGION_ID} asChild>
      <section
        ref={pageRef}
        className="catalogue-results-page"
        onPointerDownCapture={handlePointerScrollStart}
        onScrollCapture={handleScroll}
        onWheelCapture={handlePointerScrollStart}
      >
        <div className="catalogue-container">
          <CatalogueHeader
            values={values}
            updateSearchParams={updateSearchParams}
            catalogueData={catalogueData}
            onOpenFilters={openFiltersModal}
            activePlatformTab={activeCatalogueTab}
            onPlatformTabChange={handleCatalogueTabChange}
            hasActivePcPortSource={hasActivePcPortSource}
            cardOrientation={cardOrientation}
            onToggleCardOrientation={handleToggleCardOrientation}
          />

          {activeCatalogueTab === "games" ? (
            <div className="catalogue-content">
              <CatalogueGrid
                mode={mode}
                search={search}
                pageSize={pageSize}
                hasNextPage={hasNextPage}
                loadMore={handleLoadMore}
                cardOrientation={cardOrientation}
                onOpenContextMenu={handleOpenContextMenu}
              />
            </div>
          ) : activeCatalogueTab === "pc-port" ? (
            <div className="catalogue-content">
              <PcPortBigPictureView
                sortBy={values.sortBy}
                sortOrder={values.sortOrder}
                cardOrientation={cardOrientation}
                onOpenContextMenu={handleOpenContextMenu}
              />
            </div>
          ) : activeCatalogueTab === "mac-native" ? (
            <div className="catalogue-content">
              <MacNativeBigPictureView
                sortBy={values.sortBy}
                sortOrder={values.sortOrder}
                cardOrientation={cardOrientation}
                onOpenContextMenu={handleOpenContextMenu}
              />
            </div>
          ) : activeCatalogueTab === "switch1" ? (
            <div className="catalogue-content">
              <SwitchBigPictureView
                generation="switch1"
                sortBy={values.sortBy}
                sortOrder={values.sortOrder}
                cardOrientation={cardOrientation}
                onOpenContextMenu={handleOpenContextMenu}
              />
            </div>
          ) : activeCatalogueTab === "switch2" ? (
            <div className="catalogue-content">
              <SwitchBigPictureView
                generation="switch2"
                sortBy={values.sortBy}
                sortOrder={values.sortOrder}
                cardOrientation={cardOrientation}
                onOpenContextMenu={handleOpenContextMenu}
              />
            </div>
          ) : (
            <div className="catalogue-content">
              <BloodWineToolsBigPictureView />
            </div>
          )}
        </div>

        <ContextMenu
          ariaLabel="Catalogue game context menu"
          items={catalogueMenuItems}
          visible={contextMenuState.visible}
          position={contextMenuState.position}
          onClose={handleCloseContextMenu}
          restoreFocusId={contextMenuState.restoreFocusId}
        />

        <CatalogueFiltersModal
          visible={isFiltersModalOpen}
          catalogueData={catalogueData}
          filterTypes={filterTypes}
          values={values}
          updateSearchParams={updateSearchParams}
          onClose={() => setIsFiltersModalOpen(false)}
        />
      </section>
    </HorizontalFocusGroup>
  );
}
