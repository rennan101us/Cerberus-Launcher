import {
  getClassicsLaunchErrorCode,
  getRegionsFromSkus,
  getSkuRegionFlag,
} from "@renderer/helpers";
import { useInstallerProgress } from "../../hooks/use-installer-progress";
import {
  getInstallerOpenError,
  type GameShop,
  type ShopAssets,
  type LibraryGame,
} from "@types";
import {
  hasCloudSaveExecutableSelection,
  getEpicLaunchOptions,
  getInstalledStoreMembers,
  getOfficialStoreMembers,
  isEpicMemberInCurrentScope,
  getEpicMemberDownload,
  isEpicUpdateInterrupted,
  isLibraryGameDownloading,
} from "@shared";
import { useEpicManagedConnection } from "@renderer/hooks/use-epic-managed";
import { useEpicGameUpdate } from "@renderer/hooks/use-epic-game-update";
import { useFinishedDownloadStep } from "@renderer/hooks/use-finished-download-step";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import {
  buildLibraryToastOptions,
  getBigPictureGameAchievementsPath,
  getBigPictureGameDetailsPath,
  getItemFocusTarget,
} from "../../helpers";
import {
  getSimilarGamesSectionState,
  SIMILAR_GAMES_LIMIT,
} from "@renderer/hooks/similar-games";
import { useSimilarGames } from "@renderer/hooks/use-similar-games";
import type { LibraryToastSource } from "../../helpers/library-toast";
import {
  Typography,
  VerticalFocusGroup,
  Divider,
  FocusItem,
  FocusCarousel,
} from "../../components";
import {
  ConfirmationModal,
  DiscSelectionModal,
  DownloadGameModal,
  ExecutablePickerModal,
  type ExecutablePickerTarget,
} from "../../components/modals";
import { SwitchPortModal } from "@renderer/pages/game-details/modals/switch-port-modal/switch-port-modal";
import { BpMacCompatibilitySection as MacCompatibilitySection } from "../../components/pages/game/mac-compatibility-section";
import { GameModsTab } from "@renderer/pages/game-details/mods/game-mods-tab";
import { RedWineSidebarSection } from "../../components/pages/game/red-wine-sidebar-section";
import type { GameModItem } from "@types";
import {
  ControllerSupportBox,
  GameReviews,
  GameSettingsModal,
  GamePlayModesBox,
  Hero,
  HowLongToBeatBox,
  PlaytimeBar,
  ProtonDBSection,
  RequirementsToPlay,
  ScreenshotCarousel,
  SupportedLanguages,
} from "../../components/pages/game";
import { useGameSettingsModalState } from "../../components/pages/game/game-settings-modal/use-game-settings-modal-state";
import { BigPictureCloudSaveProvider } from "../../components/pages/game/cloud-save-v2";
import {
  useBigPictureToast,
  useGameDetails,
  useHeaderTitle,
  useNavigationScreenActions,
} from "../../hooks";
import {
  BIG_PICTURE_SIDEBAR_ITEM_IDS,
  BIG_PICTURE_SIDEBAR_REGION_ID,
} from "../../layout";
import {
  GAME_COMMENTS_ACTION_ROWS_REGION_ID,
  GAME_DESCRIPTION_BOTTOM_ENTRY_ID,
  GAME_DESCRIPTION_BODY_ID,
  GAME_DESCRIPTION_REGION_ID,
  GAME_HERO_ACTIONS_REGION_ID,
  GAME_MEDIA_CAROUSEL_REGION_ID,
  GAME_PAGE_REGION_ID,
  GAME_SIMILAR_GAMES_REGION_ID,
  GAME_SIDEBAR_CONTROLLER_SUPPORT_ID,
  GAME_SIDEBAR_HLTB_ID,
  GAME_SIDEBAR_LANGUAGES_ID,
  GAME_SIDEBAR_METADATA_ID,
  GAME_SIDEBAR_PLAY_MODES_ID,
  GAME_SIDEBAR_PROTONDB_ID,
  GAME_SIDEBAR_REGION_ID,
  GAME_SIDEBAR_REQUIREMENTS_ID,
  getGameSimilarGameItemId,
} from "../../components/pages/game/navigation";
import { NavigationService, type FocusOverrideTarget } from "../../services";
import { useNavigationStore } from "../../stores";
import { useBigPictureDownloadsStore } from "../../stores/downloads.store";
import { extractGenreNames } from "./game-metadata";
import "./game.scss";
import { EpicCloudSaves } from "../../components/pages/game/epic-cloud-saves";
import { EpicCloudSaveConflictModal } from "../../components/modals/epic-cloud-save-conflict-modal";
import { Button, Modal, HorizontalFocusGroup } from "../../components/common";
import {
  canRetryEpicLaunchWithLocalSaves,
  getEpicLaunchError,
  getEpicManagedError,
} from "@renderer/helpers/epic-managed-error";

import {
  CLASSICS_LAUNCH_FALLBACK,
  CLASSICS_LAUNCH_NOTICES,
  DESCRIPTION_FOCUS_ENTRY_MARGIN,
  DESCRIPTION_RETURN_MIN_VISIBLE_RATIO,
  DESCRIPTION_SCROLL_ANIMATION_DURATION,
  DESCRIPTION_SCROLL_EDGE_TOLERANCE,
  DESCRIPTION_SCROLL_STEP,
  REGION_LABELS,
  clamp,
  easeOutCubic,
} from "./game-page-constants";
import {
  buildDescriptionSections,
  preprocessSteamDescriptionDocument,
} from "./game-description-parser";
import {
  SimilarGamesEmptyState,
  SimilarGamesSkeleton,
} from "./similar-games-states";

export default function Game() {
  const { t } = useTranslation("big_picture");
  const { showErrorToast, showSuccessToast, showWarningToast } =
    useBigPictureToast();
  const { shop, objectId } = useParams<{ shop: GameShop; objectId: string }>();
  const navigate = useNavigate();

  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isSwitchPortModalOpen, setIsSwitchPortModalOpen] = useState(false);
  const [isDiscSelectionModalOpen, setIsDiscSelectionModalOpen] =
    useState(false);
  const [isGameSettingsModalOpen, setIsGameSettingsModalOpen] = useState(false);
  const [pendingClassicsLaunch, setPendingClassicsLaunch] = useState<{
    discPath?: string;
  } | null>(null);
  const [isAddingToLibrary, setIsAddingToLibrary] = useState(false);
  const [hasNavigableComments, setHasNavigableComments] = useState(false);
  const [activeMediaItemId, setActiveMediaItemId] = useState<string | null>(
    null
  );
  const navigation = NavigationService.getInstance();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const descriptionContainerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusIdRef = useRef<string | null>(null);
  const lastMainContentFocusIdRef = useRef<string | null>(null);
  const descriptionScrollAnimationFrameRef = useRef<number | null>(null);
  const preserveDescriptionScrollOnNextBodyFocusRef = useRef(false);
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const navigationNodes = useNavigationStore((state) => state.nodes);
  const navigationRegions = useNavigationStore((state) => state.regions);
  const navigationNodesById = useMemo(
    () => new Map(navigationNodes.map((node) => [node.id, node])),
    [navigationNodes]
  );
  const navigationRegionsById = useMemo(
    () => new Map(navigationRegions.map((region) => [region.id, region])),
    [navigationRegions]
  );
  const isRegionWithinTree = useCallback(
    (regionId: string | null, targetRegionId: string) => {
      let currentRegionId = regionId;

      while (currentRegionId) {
        if (currentRegionId === targetRegionId) {
          return true;
        }

        currentRegionId =
          navigationRegionsById.get(currentRegionId)?.parentRegionId ?? null;
      }

      return false;
    },
    [navigationRegionsById]
  );
  const isMainContentFocusId = useCallback(
    (focusId: string | null) => {
      if (!focusId) {
        return false;
      }

      const regionId = navigationNodesById.get(focusId)?.regionId ?? null;

      if (!isRegionWithinTree(regionId, GAME_PAGE_REGION_ID)) {
        return false;
      }

      return (
        !isRegionWithinTree(regionId, GAME_SIDEBAR_REGION_ID) &&
        !isRegionWithinTree(regionId, BIG_PICTURE_SIDEBAR_REGION_ID)
      );
    },
    [isRegionWithinTree, navigationNodesById]
  );
  const {
    shopDetails,
    game,
    presentationGame,
    downloadGame,
    catalogueGame,
    stats: _stats,
    isGameRunning,
    runningSessionDurationInMillis,
    isLoading,
    howLongToBeat,
    protonDBData,
    achievements,
    preferredAssets,
    openGame,
    closeGame,
    toggleFavorite,
    toggleBacklog,
    updateGame,
    refreshGameDetails,
  } = useGameDetails(objectId!, shop!);

  const [metacriticScore, setMetacriticScore] = useState<number | null>(null);
  const [availableMods, setAvailableMods] = useState<GameModItem[]>([]);
  const [loadingMods, setLoadingMods] = useState(false);

  const loadCompatibleMods = useCallback(async () => {
    const targetShop = game?.shop ?? shop;
    const targetId = game?.objectId ?? objectId;
    const targetTitle = game?.title ?? shopDetails?.name ?? "";
    if (
      !targetShop ||
      !targetId ||
      !targetTitle ||
      targetShop === "xbox" ||
      targetShop === "luna" ||
      targetShop === "geforce_now"
    ) {
      setAvailableMods([]);
      return;
    }
    setLoadingMods(true);
    try {
      const mods = await window.electron?.modsSearch?.(
        targetShop,
        targetId,
        targetTitle
      );
      setAvailableMods(Array.isArray(mods) ? mods : []);
    } catch {
      setAvailableMods([]);
    } finally {
      setLoadingMods(false);
    }
  }, [game?.objectId, game?.shop, game?.title, objectId, shop, shopDetails?.name]);

  useEffect(() => {
    void loadCompatibleMods();
  }, [loadCompatibleMods]);

  useEffect(() => {
    const scoreFromShop = (
      shopDetails as { metacritic?: { score?: number } } | null
    )?.metacritic?.score;
    if (typeof scoreFromShop === "number" && scoreFromShop > 0) {
      setMetacriticScore(scoreFromShop);
      return;
    }
    const title = game?.title ?? shopDetails?.name ?? "";
    if (!title) {
      setMetacriticScore(null);
      return;
    }
    let active = true;
    window.electron
      ?.getMetacriticScore?.(title, shopDetails?.release_date?.date)
      .then((res) => {
        if (!active) return;
        const val = typeof res === "number" ? res : (res as { score?: number } | null)?.score ?? null;
        setMetacriticScore(val && val > 0 ? val : null);
      })
      .catch(() => {
        if (active) setMetacriticScore(null);
      });
    return () => {
      active = false;
    };
  }, [game?.title, shopDetails]);
  const members = presentationGame?.members ?? (game ? [game] : []);
  const installedMembers = getInstalledStoreMembers(members);
  const epicMember = getOfficialStoreMembers(members).epic;
  const [showStoreSelection, setShowStoreSelection] = useState(false);
  const [showEpicUpdate, setShowEpicUpdate] = useState(false);
  const lastPacket = useBigPictureDownloadsStore((state) => state.lastPacket);
  const { installationAvailable: epicInstallationAvailable, connection } =
    useEpicManagedConnection();
  const installedEpicMember =
    epicMember?.epicInstallation && epicMember.executablePath
      ? epicMember
      : null;
  const epicDownload = getEpicMemberDownload(installedEpicMember, downloadGame);
  const epicUpdate = useEpicGameUpdate(
    installedEpicMember,
    epicInstallationAvailable &&
      isEpicMemberInCurrentScope(installedEpicMember, connection),
    epicDownload?.status
  );
  const epicUpdateInterrupted =
    !!epicDownload && isEpicUpdateInterrupted(epicDownload);
  const epicUpdateInProgress =
    !!epicDownload?.epic?.update &&
    (isLibraryGameDownloading({ download: epicDownload }) ||
      !!epicDownload.queued);
  const refreshEpicUpdate = epicUpdate.refresh;
  const requestEpicUpdate = epicUpdate.start;
  const [localSaveRetry, setLocalSaveRetry] = useState<{
    member: LibraryGame;
    skipUpdateCheck: boolean;
  } | null>(null);
  const [epicSaveConflict, setEpicSaveConflict] = useState<LibraryGame | null>(
    null
  );
  const [canRetryOffline, setCanRetryOffline] = useState(false);
  const [canRetryLocalSaves, setCanRetryLocalSaves] = useState(false);
  const launchGeneration = useRef(0);
  const invalidateLaunch = useCallback(() => {
    launchGeneration.current++;
  }, []);
  useEffect(() => {
    const invalidate = () => {
      invalidateLaunch();
      setShowStoreSelection(false);
      setLocalSaveRetry(null);
      setEpicSaveConflict(null);
    };
    invalidate();
    const stop = window.electron?.onEpicConnectionChanged?.(invalidate);
    return () => {
      invalidateLaunch();
      stop?.();
    };
  }, [shop, objectId, invalidateLaunch]);
  const offerEpicLaunchRecovery = useCallback(
    async (
      member: LibraryGame,
      generation: number,
      skipUpdateCheck: boolean
    ) => {
      if (typeof window.electron.getEpicCloudSaveState !== "function") return;
      const state = await window.electron
        .getEpicCloudSaveState(member.objectId)
        .catch(() => null);
      if (generation !== launchGeneration.current) return;
      if (state?.status === "conflict") {
        setEpicSaveConflict(member);
        return;
      }
      if (
        canRetryEpicLaunchWithLocalSaves(state) ||
        state?.canRunOffline === true
      ) {
        setLocalSaveRetry({ member, skipUpdateCheck });
        setCanRetryOffline(state?.canRunOffline === true);
        setCanRetryLocalSaves(canRetryEpicLaunchWithLocalSaves(state));
      }
    },
    []
  );
  const reportLaunchFailure = useCallback(
    async (
      member: LibraryGame,
      error: unknown,
      generation: number,
      skipUpdateCheck: boolean
    ) => {
      const code =
        member.shop === "epic" ? getEpicLaunchError(error) : undefined;
      if (code === "save-conflict") {
        setEpicSaveConflict(member);
        return;
      }
      if (code === "update-required") void refreshEpicUpdate(true);
      const translation = code ? getEpicManagedError(code) : null;
      showErrorToast(
        translation
          ? t(translation.key, { ns: translation.ns })
          : t("epic_launch_failed", { ns: "game_details" })
      );
      if (member.shop === "epic")
        await offerEpicLaunchRecovery(member, generation, skipUpdateCheck);
    },
    [showErrorToast, t, refreshEpicUpdate, offerEpicLaunchRecovery]
  );
  const launchMember = useCallback(
    async (
      member: LibraryGame,
      localOnce = false,
      offline = false,
      skipUpdateCheck = false
    ) => {
      if (!member.executablePath) return;
      setShowStoreSelection(false);
      setLocalSaveRetry(null);
      setEpicSaveConflict(null);
      setCanRetryOffline(false);
      setCanRetryLocalSaves(false);
      const generation = launchGeneration.current;
      try {
        await window.electron.openGame(
          member.shop,
          member.objectId,
          member.executablePath,
          member.launchOptions,
          getEpicLaunchOptions(localOnce, offline, skipUpdateCheck)
        );
      } catch (error) {
        if (generation !== launchGeneration.current) return;
        await reportLaunchFailure(member, error, generation, skipUpdateCheck);
      }
    },
    [reportLaunchFailure]
  );
  const playEpicMember = useCallback(
    (member: LibraryGame) => {
      setShowStoreSelection(false);
      if (epicUpdateInProgress) {
        showWarningToast(t("epic_updating", { ns: "game_details" }));
        return;
      }
      if (epicUpdate.update || epicUpdateInterrupted) {
        setShowEpicUpdate(true);
        return;
      }
      void launchMember(member);
    },
    [
      epicUpdate.update,
      epicUpdateInterrupted,
      epicUpdateInProgress,
      launchMember,
      showWarningToast,
      t,
    ]
  );
  const startEpicUpdate = useCallback(
    async (resume = false) => {
      setShowEpicUpdate(false);
      const result = await requestEpicUpdate(lastPacket !== null, resume);
      if (result.ok) {
        await updateGame();
        globalThis.window.dispatchEvent(new Event("library-update"));
        return;
      }
      const translation = getEpicManagedError(result.error);
      showErrorToast(t("epic_update_failed", { ns: "game_details" }), {
        message: t(translation.key, { ns: translation.ns }),
      });
    },
    [requestEpicUpdate, lastPacket, updateGame, showErrorToast, t]
  );
  const resumeEpicUpdate = useCallback(async () => {
    if (!installedEpicMember) return;
    if (epicDownload?.status !== "paused" && epicDownload?.status !== "error") {
      await startEpicUpdate(true);
      return;
    }
    setShowEpicUpdate(false);
    try {
      const resumed = await window.electron.resumeGameDownload(
        installedEpicMember.shop,
        installedEpicMember.objectId,
        "queueIfActive"
      );
      if (resumed === false)
        showErrorToast(t("epic_update_failed", { ns: "game_details" }));
    } catch {
      showErrorToast(t("epic_update_failed", { ns: "game_details" }));
    }
    await updateGame();
  }, [
    installedEpicMember,
    epicDownload?.status,
    startEpicUpdate,
    showErrorToast,
    t,
    updateGame,
  ]);
  const { launchSettings, customizationSettings, cloudSettings } =
    useGameSettingsModalState({
      game,
      visible: isGameSettingsModalOpen,
      updateGame,
      refreshGameDetails,
    });
  const canAddToLibrary = shop !== "custom";
  const resolvedGameTitle =
    preferredAssets.title || game?.title || "Download Game";
  const gameToastSource = useMemo<LibraryToastSource>(
    () => ({
      objectId: objectId ?? "",
      shop: shop ?? "steam",
      title: resolvedGameTitle,
      iconUrl: preferredAssets.iconUrl,
      customIconUrl: null,
      libraryHeroImageUrl: preferredAssets.libraryHeroImageUrl,
      customHeroImageUrl: null,
      libraryImageUrl: preferredAssets.libraryImageUrl,
      logoImageUrl: preferredAssets.logoImageUrl,
      customLogoImageUrl: null,
      logoPosition: preferredAssets.logoPosition,
      coverImageUrl: preferredAssets.coverImageUrl,
      downloadSources: preferredAssets.downloadSources,
    }),
    [objectId, preferredAssets, resolvedGameTitle, shop]
  );
  const shouldShowProtonSection =
    Boolean(protonDBData) &&
    (import.meta.env.DEV || globalThis.window.electron?.platform === "linux");
  const descriptionBlocks = useMemo(() => {
    const document = preprocessSteamDescriptionDocument(
      shopDetails?.detailed_description ?? ""
    );

    return buildDescriptionSections(document);
  }, [shopDetails?.detailed_description]);
  const hasDescription = descriptionBlocks.length > 0;
  const hasMedia =
    (shopDetails?.movies?.length ?? 0) > 0 ||
    (shopDetails?.screenshots?.length ?? 0) > 0;
  const isLaunchboxGame = shop === "launchbox";
  const isCustomGame = shop === "custom";
  const developer = shopDetails?.developers?.[0] ?? "";
  const publisher = shopDetails?.publishers?.[0] ?? "";
  const releaseDate = shopDetails?.release_date?.date ?? "";
  const shopGenres = useMemo(() => {
    return extractGenreNames(shopDetails?.genres ?? []);
  }, [shopDetails?.genres]);
  const {
    games: similarGames,
    isLoading: areSimilarGamesLoading,
    isEligible: areSimilarGamesEligible,
  } = useSimilarGames({
    objectId: catalogueGame.objectId,
    shop: catalogueGame.shop,
  });
  const similarCarouselGames = useMemo<ShopAssets[]>(
    () =>
      similarGames.map((similarGame) => ({
        objectId: similarGame.objectId,
        shop: similarGame.shop,
        title: similarGame.title,
        iconUrl: similarGame.iconUrl,
        libraryHeroImageUrl: similarGame.libraryHeroImageUrl,
        libraryImageUrl: similarGame.libraryImageUrl,
        logoImageUrl: similarGame.logoImageUrl,
        logoPosition: null,
        coverImageUrl: similarGame.coverImageUrl,
        downloadSources: similarGame.downloadSources,
      })),
    [similarGames]
  );
  const similarGamesSectionState = getSimilarGamesSectionState(
    areSimilarGamesEligible,
    areSimilarGamesLoading,
    similarCarouselGames.length
  );
  const hasSimilarGames = similarGamesSectionState === "ready";
  const shouldRenderSimilarGames = similarGamesSectionState !== "hidden";
  const launchboxRegions = useMemo(
    () =>
      shopDetails?.skus && shopDetails.skus.length > 0
        ? getRegionsFromSkus(shopDetails.skus)
        : [],
    [shopDetails?.skus]
  );
  const descriptionEntryTarget = useMemo(
    () =>
      hasDescription ? getItemFocusTarget(GAME_DESCRIPTION_BODY_ID) : undefined,
    [hasDescription]
  );
  const descriptionBottomEntryTarget = useMemo(
    () =>
      hasDescription
        ? getItemFocusTarget(GAME_DESCRIPTION_BOTTOM_ENTRY_ID)
        : undefined,
    [hasDescription]
  );
  const commentsEntryTarget = useMemo(() => {
    if (!hasNavigableComments) {
      return undefined;
    }

    return {
      type: "region" as const,
      regionId: GAME_COMMENTS_ACTION_ROWS_REGION_ID,
      entryDirection: "down" as const,
      preferRememberedFocus: true,
    };
  }, [hasNavigableComments]);
  const similarGamesEntryTarget = useMemo(() => {
    if (!hasSimilarGames) return undefined;

    return {
      type: "region" as const,
      regionId: GAME_SIMILAR_GAMES_REGION_ID,
      entryDirection: "down" as const,
      preferRememberedFocus: true,
    };
  }, [hasSimilarGames]);
  const bodyUpNavigationTarget = useMemo<FocusOverrideTarget>(() => {
    if (activeMediaItemId) {
      return getItemFocusTarget(activeMediaItemId);
    }

    if (hasMedia) {
      return {
        type: "region",
        regionId: GAME_MEDIA_CAROUSEL_REGION_ID,
        entryDirection: "up",
        preferRememberedFocus: true,
      };
    }

    return {
      type: "region",
      regionId: GAME_HERO_ACTIONS_REGION_ID,
      entryDirection: "up",
      preferRememberedFocus: true,
    };
  }, [activeMediaItemId, hasMedia]);
  const sidebarStatsEntryTarget = useMemo<FocusOverrideTarget>(
    () => ({
      type: "region",
      regionId: GAME_SIDEBAR_REGION_ID,
      entryDirection: "left",
      preferRememberedFocus: true,
    }),
    []
  );
  const bodyRightNavigationTarget = useMemo<FocusOverrideTarget>(
    () => sidebarStatsEntryTarget,
    [sidebarStatsEntryTarget]
  );
  const contentBelowHeroTarget = useMemo(() => {
    if (activeMediaItemId) {
      return getItemFocusTarget(activeMediaItemId);
    }

    if (hasMedia) {
      return {
        type: "region" as const,
        regionId: GAME_MEDIA_CAROUSEL_REGION_ID,
        entryDirection: "down" as const,
        preferRememberedFocus: true,
      };
    }

    return (
      descriptionEntryTarget ?? similarGamesEntryTarget ?? commentsEntryTarget
    );
  }, [
    activeMediaItemId,
    commentsEntryTarget,
    descriptionEntryTarget,
    hasMedia,
    similarGamesEntryTarget,
  ]);
  const sidebarEntryTarget = useMemo(
    () => sidebarStatsEntryTarget,
    [sidebarStatsEntryTarget]
  );
  const heroActionsLeftNavigationTarget = useMemo(
    () => ({
      type: "region" as const,
      regionId: GAME_HERO_ACTIONS_REGION_ID,
      entryDirection: "left" as const,
      preferRememberedFocus: true,
    }),
    []
  );
  const commentsTopNavigationTarget = useMemo(() => {
    if (similarGamesEntryTarget) {
      return {
        ...similarGamesEntryTarget,
        entryDirection: "up" as const,
      };
    }

    if (descriptionBottomEntryTarget) {
      return descriptionBottomEntryTarget;
    }

    if (hasMedia) {
      return contentBelowHeroTarget ?? heroActionsLeftNavigationTarget;
    }

    return heroActionsLeftNavigationTarget;
  }, [
    contentBelowHeroTarget,
    descriptionBottomEntryTarget,
    hasMedia,
    heroActionsLeftNavigationTarget,
    similarGamesEntryTarget,
  ]);

  const similarGamesTopNavigationTarget = useMemo<FocusOverrideTarget>(() => {
    if (descriptionBottomEntryTarget) return descriptionBottomEntryTarget;
    if (activeMediaItemId) return getItemFocusTarget(activeMediaItemId);

    if (hasMedia) {
      return {
        type: "region",
        regionId: GAME_MEDIA_CAROUSEL_REGION_ID,
        entryDirection: "up",
        preferRememberedFocus: true,
      };
    }

    return heroActionsLeftNavigationTarget;
  }, [
    activeMediaItemId,
    descriptionBottomEntryTarget,
    hasMedia,
    heroActionsLeftNavigationTarget,
  ]);

  const macCompatEntryTarget = useMemo(() => {
    if (isCustomGame || !game?.title) return undefined;

    return {
      type: "region" as const,
      regionId: "game-mac-compat-region",
      entryDirection: "down" as const,
      preferRememberedFocus: true,
    };
  }, [game?.title, isCustomGame]);

  const getSimilarGameNavigationOverrides = useCallback(
    (_similarGame: ShopAssets, index: number, games: ShopAssets[]) => ({
      up: similarGamesTopNavigationTarget,
      down:
        macCompatEntryTarget ??
        commentsEntryTarget ??
        ({ type: "block" } as const),
      ...(index === 0
        ? { left: getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS.home) }
        : {}),
      ...(index === games.length - 1
        ? { right: { type: "block" as const } }
        : {}),
    }),
    [commentsEntryTarget, macCompatEntryTarget, similarGamesTopNavigationTarget]
  );
  const getSimilarGameItemId = useCallback(
    (similarGame: ShopAssets) =>
      getGameSimilarGameItemId(
        shop!,
        objectId!,
        similarGame.shop,
        similarGame.objectId
      ),
    [objectId, shop]
  );
  useHeaderTitle(resolvedGameTitle);

  const handleOpenDownloadModal = useCallback(() => {
    setIsDownloadModalOpen(true);
  }, []);

  const installStep = useFinishedDownloadStep(downloadGame);
  const installerProgress = useInstallerProgress(
    downloadGame?.shop,
    downloadGame?.objectId,
    installStep === "installing"
  );
  const [executablePickerTarget, setExecutablePickerTarget] =
    useState<ExecutablePickerTarget | null>(null);

  const handleInstall = useCallback(async () => {
    if (!downloadGame) return;

    const result = await globalThis.window.electron
      .openGameInstaller(downloadGame.shop, downloadGame.objectId)
      .catch(() => "failed" as const);

    const error = getInstallerOpenError(result);
    if (error) {
      showErrorToast(t(error, { ns: "downloads" }));
    }

    await refreshGameDetails();
  }, [downloadGame, refreshGameDetails, showErrorToast, t]);

  const handleExtract = useCallback(async () => {
    if (!downloadGame) return;

    await globalThis.window.electron.extractGameDownload(
      downloadGame.shop,
      downloadGame.objectId
    );
    globalThis.window.dispatchEvent(new Event("library-update"));
    await refreshGameDetails();
  }, [downloadGame, refreshGameDetails]);

  const handleSelectExecutable = useCallback(() => {
    if (!downloadGame) return;

    setExecutablePickerTarget({
      shop: downloadGame.shop,
      objectId: downloadGame.objectId,
    });
  }, [downloadGame]);

  const handleCloseExecutablePicker = useCallback(() => {
    setExecutablePickerTarget(null);
  }, []);

  const handleExecutableSaved = useCallback(() => {
    void refreshGameDetails();
  }, [refreshGameDetails]);

  const handleCloseDownloadModal = useCallback(() => {
    setIsDownloadModalOpen(false);
  }, []);

  const handleAddToLibrary = useCallback(async () => {
    if (
      !shop ||
      !objectId ||
      !canAddToLibrary ||
      game ||
      isAddingToLibrary ||
      !shopDetails
    ) {
      return;
    }

    setIsAddingToLibrary(true);

    try {
      await globalThis.window.electron.addGameToLibrary(
        shop,
        objectId,
        resolvedGameTitle,
        shopDetails.platform ?? null
      );
      await updateGame();
      globalThis.window.dispatchEvent(new Event("library-update"));

      const { title, ...toastOptions } = await buildLibraryToastOptions(
        gameToastSource,
        "added"
      );
      showSuccessToast(title, toastOptions);
    } finally {
      setIsAddingToLibrary(false);
    }
  }, [
    canAddToLibrary,
    game,
    gameToastSource,
    isAddingToLibrary,
    objectId,
    resolvedGameTitle,
    shop,
    showSuccessToast,
    shopDetails,
    updateGame,
  ]);

  const launchClassicsWithErrorHandling = useCallback(
    async (discPath?: string, force?: boolean) => {
      if (!game) return;

      try {
        await openGame(discPath, force);
        await updateGame();
        globalThis.window.dispatchEvent(new Event("library-update"));
      } catch (error) {
        const code = getClassicsLaunchErrorCode(error);

        if (code === "EMULATOR_ALREADY_RUNNING") {
          setPendingClassicsLaunch({ discPath });
          return;
        }

        // The port is already open: nothing failed.
        if (code === "RECOMPILATION_ALREADY_RUNNING") return;

        const notice =
          (code && CLASSICS_LAUNCH_NOTICES[code]) ?? CLASSICS_LAUNCH_FALLBACK;

        const options = notice.opensSettings
          ? {
              message: notice.message,
              fallbackVisual: "settings" as const,
              action: {
                label: "Open Settings",
                onClick: () => navigate("/settings"),
              },
            }
          : { message: notice.message };

        if (notice.kind === "success") {
          showSuccessToast(notice.title, options);
        } else {
          showErrorToast(notice.title, options);
        }

        if (notice.opensSettings) navigate("/settings");
      }
    },
    [game, navigate, openGame, showErrorToast, showSuccessToast, updateGame]
  );

  const handlePlayGame = useCallback(async () => {
    if (!game) return;

    if (game.shop === "geforce_now") {
      await globalThis.window.electron.openGame(
        "geforce_now",
        game.objectId,
        ""
      );
      return;
    }

    if (game.shop === "xbox" || game.shop === "luna") {
      const savedLunaUrl = game.launchOptions?.trim();
      const cloudUrl =
        game.shop === "xbox"
          ? `https://www.xbox.com/play/launch/${game.objectId}`
          : savedLunaUrl &&
              /^https:\/\/luna\.amazon\.[a-z.]+\/game\//i.test(savedLunaUrl)
            ? savedLunaUrl
            : `https://luna.amazon.com/game/${game.objectId}`;
      await globalThis.window.electron.browser?.openTab(cloudUrl);
      return;
    }

    if (game.shop !== "launchbox") {
      if (
        installedMembers.some((member) => member.shop === "steam") &&
        installedMembers.some((member) => member.shop === "epic")
      ) {
        setShowStoreSelection(true);
        return;
      }
      if (game.shop === "epic" && game.epicInstallation) {
        playEpicMember(game);
        return;
      }
      await openGame();
      return;
    }

    const discs = game.discs ?? [];

    if (
      discs.length === 0 ||
      (discs.length === 1 && game.selectedDiscPath !== null)
    ) {
      await launchClassicsWithErrorHandling();
      return;
    }

    if (game.dontAskDiscSelection && game.selectedDiscPath) {
      await launchClassicsWithErrorHandling(game.selectedDiscPath);
      return;
    }

    setIsDiscSelectionModalOpen(true);
  }, [
    game,
    installedMembers,
    launchClassicsWithErrorHandling,
    openGame,
    playEpicMember,
  ]);

  const handleDiscSelectionConfirm = useCallback(
    async (discPath: string, dontAskAgain: boolean) => {
      if (!game) return;

      setIsDiscSelectionModalOpen(false);

      try {
        await globalThis.window.electron.updateClassicsDisc(
          game.shop,
          game.objectId,
          {
            selectedDiscPath: discPath,
            dontAskDiscSelection: dontAskAgain,
          }
        );
        await updateGame();
        globalThis.window.dispatchEvent(new Event("library-update"));
      } catch {
        // Updating the preference is non-fatal; the selected disc can still launch.
      }

      await launchClassicsWithErrorHandling(discPath);
    },
    [game, launchClassicsWithErrorHandling, updateGame]
  );

  const focusNavigationTarget = useCallback(
    (target?: FocusOverrideTarget) => {
      if (!target || target.type === "block") {
        return false;
      }

      if (target.type === "item") {
        return navigation.setFocus(target.itemId) !== null;
      }

      return (
        navigation.setFocusRegion(
          target.regionId,
          target.entryDirection ?? "right",
          {
            preferRememberedFocus: target.preferRememberedFocus,
          }
        ) !== null
      );
    },
    [navigation]
  );

  const getDescriptionScrollBounds = useCallback(() => {
    const descriptionContainer = descriptionContainerRef.current;
    const pageElement = pageRef.current;

    if (!descriptionContainer || !pageElement) {
      return null;
    }

    const pageRect = pageElement.getBoundingClientRect();
    const descriptionRect = descriptionContainer.getBoundingClientRect();
    const descriptionTop =
      pageElement.scrollTop + (descriptionRect.top - pageRect.top);
    const descriptionBottom = descriptionTop + descriptionRect.height;

    return {
      pageElement,
      descriptionTop,
      descriptionBottom,
      pageClientHeight: pageElement.clientHeight,
      maxScrollTop: Math.max(
        0,
        pageElement.scrollHeight - pageElement.clientHeight
      ),
      viewportTop: pageElement.scrollTop,
      viewportBottom: pageElement.scrollTop + pageElement.clientHeight,
    };
  }, []);

  const isDescriptionVisibleEnoughForReturn = useCallback(() => {
    const bounds = getDescriptionScrollBounds();

    if (!bounds) {
      return false;
    }

    const descriptionHeight = bounds.descriptionBottom - bounds.descriptionTop;

    if (descriptionHeight <= 0) {
      return false;
    }

    const visibleHeight = Math.max(
      0,
      Math.min(bounds.descriptionBottom, bounds.viewportBottom) -
        Math.max(bounds.descriptionTop, bounds.viewportTop)
    );

    return (
      visibleHeight / descriptionHeight >= DESCRIPTION_RETURN_MIN_VISIBLE_RATIO
    );
  }, [getDescriptionScrollBounds]);

  const sidebarMainContentReturnTarget = (() => {
    const lastMainContentFocusId = lastMainContentFocusIdRef.current;

    if (
      lastMainContentFocusId &&
      isMainContentFocusId(lastMainContentFocusId) &&
      lastMainContentFocusId !== GAME_DESCRIPTION_BODY_ID
    ) {
      return getItemFocusTarget(lastMainContentFocusId);
    }

    if (
      lastMainContentFocusId === GAME_DESCRIPTION_BODY_ID &&
      isMainContentFocusId(lastMainContentFocusId) &&
      isDescriptionVisibleEnoughForReturn()
    ) {
      return getItemFocusTarget(lastMainContentFocusId);
    }

    if (activeMediaItemId) {
      return getItemFocusTarget(activeMediaItemId);
    }

    if (hasMedia) {
      return {
        type: "region" as const,
        regionId: GAME_MEDIA_CAROUSEL_REGION_ID,
        entryDirection: "left" as const,
        preferRememberedFocus: true,
      };
    }

    return heroActionsLeftNavigationTarget;
  })();

  const sidebarCarouselLeftNavigationTarget = useMemo(
    () => sidebarMainContentReturnTarget,
    [sidebarMainContentReturnTarget]
  );

  const sidebarCarouselNavigationOverrides = useMemo(
    () => ({
      left: sidebarCarouselLeftNavigationTarget,
      right: { type: "block" as const },
    }),
    [sidebarCarouselLeftNavigationTarget]
  );

  const sidebarLanguagesNavigationOverrides = useMemo(
    () => ({
      ...sidebarCarouselNavigationOverrides,
      down: { type: "block" as const },
    }),
    [sidebarCarouselNavigationOverrides]
  );

  const scrollPageBy = useCallback((delta: number) => {
    const pageElement = pageRef.current;

    if (!pageElement) {
      return false;
    }

    const nextScrollTop = Math.max(
      0,
      Math.min(
        pageElement.scrollTop + delta,
        pageElement.scrollHeight - pageElement.clientHeight
      )
    );

    if (nextScrollTop === pageElement.scrollTop) {
      return false;
    }

    if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      pageElement.scrollTop = nextScrollTop;
      return true;
    }

    if (descriptionScrollAnimationFrameRef.current !== null) {
      globalThis.cancelAnimationFrame(
        descriptionScrollAnimationFrameRef.current
      );
      descriptionScrollAnimationFrameRef.current = null;
    }

    const startScrollTop = pageElement.scrollTop;
    const distance = nextScrollTop - startScrollTop;
    const startTime = globalThis.performance.now();

    const animate = (now: number) => {
      const progress = clamp(
        (now - startTime) / DESCRIPTION_SCROLL_ANIMATION_DURATION,
        0,
        1
      );
      const easedProgress = easeOutCubic(progress);

      pageElement.scrollTop = startScrollTop + distance * easedProgress;

      if (progress < 1) {
        descriptionScrollAnimationFrameRef.current =
          globalThis.requestAnimationFrame(animate);
        return;
      }

      pageElement.scrollTop = nextScrollTop;
      descriptionScrollAnimationFrameRef.current = null;
    };

    descriptionScrollAnimationFrameRef.current =
      globalThis.requestAnimationFrame(animate);
    return true;
  }, []);

  useNavigationScreenActions(
    currentFocusId === GAME_DESCRIPTION_BODY_ID
      ? {
          direction: {
            up: () => {
              const bounds = getDescriptionScrollBounds();

              if (
                bounds &&
                bounds.viewportTop >
                  bounds.descriptionTop + DESCRIPTION_SCROLL_EDGE_TOLERANCE
              ) {
                scrollPageBy(-DESCRIPTION_SCROLL_STEP);
                return;
              }

              focusNavigationTarget(bodyUpNavigationTarget);
            },
            down: () => {
              const bounds = getDescriptionScrollBounds();

              if (
                bounds &&
                bounds.viewportBottom <
                  bounds.descriptionBottom - DESCRIPTION_SCROLL_EDGE_TOLERANCE
              ) {
                scrollPageBy(DESCRIPTION_SCROLL_STEP);
                return;
              }

              focusNavigationTarget(
                similarGamesEntryTarget ?? commentsEntryTarget
              );
            },
            left: () => {
              navigation.setFocus(BIG_PICTURE_SIDEBAR_ITEM_IDS.home);
            },
            right: () => {
              focusNavigationTarget(bodyRightNavigationTarget);
            },
          },
        }
      : {}
  );

  useEffect(() => {
    if (currentFocusId !== GAME_DESCRIPTION_BOTTOM_ENTRY_ID) {
      return;
    }

    const bounds = getDescriptionScrollBounds();

    if (!bounds) {
      return;
    }

    const nextScrollTop = Math.min(
      Math.max(
        0,
        bounds.descriptionBottom -
          bounds.pageClientHeight +
          DESCRIPTION_FOCUS_ENTRY_MARGIN
      ),
      bounds.maxScrollTop
    );

    preserveDescriptionScrollOnNextBodyFocusRef.current = true;
    bounds.pageElement.scrollTop = nextScrollTop;

    const frameId = globalThis.requestAnimationFrame(() => {
      navigation.setFocus(GAME_DESCRIPTION_BODY_ID);
    });

    return () => {
      globalThis.cancelAnimationFrame(frameId);
    };
  }, [currentFocusId, getDescriptionScrollBounds, navigation]);

  useEffect(() => {
    if (currentFocusId !== GAME_DESCRIPTION_BODY_ID) {
      if (currentFocusId) {
        previousFocusIdRef.current = currentFocusId;
      }
      return;
    }

    const bounds = getDescriptionScrollBounds();

    if (!bounds) {
      previousFocusIdRef.current = currentFocusId;
      return;
    }

    if (preserveDescriptionScrollOnNextBodyFocusRef.current) {
      preserveDescriptionScrollOnNextBodyFocusRef.current = false;
      previousFocusIdRef.current = currentFocusId;
      return;
    }

    const previousFocusId = previousFocusIdRef.current;
    const previousRegionId = previousFocusId
      ? (navigationNodesById.get(previousFocusId)?.regionId ?? null)
      : null;
    const enteredFromComments = isRegionWithinTree(
      previousRegionId,
      GAME_COMMENTS_ACTION_ROWS_REGION_ID
    );
    const enteredFromSimilarGames = isRegionWithinTree(
      previousRegionId,
      GAME_SIMILAR_GAMES_REGION_ID
    );
    const enteredFromSidebar = isRegionWithinTree(
      previousRegionId,
      GAME_SIDEBAR_REGION_ID
    );
    const enteredFromGlobalSidebar = isRegionWithinTree(
      previousRegionId,
      BIG_PICTURE_SIDEBAR_REGION_ID
    );
    if (enteredFromSidebar || enteredFromGlobalSidebar) {
      previousFocusIdRef.current = currentFocusId;
      return;
    }

    const targetScrollTop =
      enteredFromComments || enteredFromSimilarGames
        ? bounds.descriptionBottom -
          bounds.pageClientHeight +
          DESCRIPTION_FOCUS_ENTRY_MARGIN
        : bounds.descriptionTop - DESCRIPTION_FOCUS_ENTRY_MARGIN;
    const nextScrollTop = Math.min(
      Math.max(0, targetScrollTop),
      bounds.maxScrollTop
    );

    const frameId = globalThis.requestAnimationFrame(() => {
      scrollPageBy(nextScrollTop - bounds.pageElement.scrollTop);
    });

    previousFocusIdRef.current = currentFocusId;

    return () => {
      globalThis.cancelAnimationFrame(frameId);
    };
  }, [
    currentFocusId,
    getDescriptionScrollBounds,
    isRegionWithinTree,
    navigationNodesById,
    scrollPageBy,
  ]);

  useEffect(() => {
    if (currentFocusId === GAME_DESCRIPTION_BODY_ID) {
      return;
    }

    if (descriptionScrollAnimationFrameRef.current !== null) {
      globalThis.cancelAnimationFrame(
        descriptionScrollAnimationFrameRef.current
      );
      descriptionScrollAnimationFrameRef.current = null;
    }

    if (currentFocusId) {
      previousFocusIdRef.current = currentFocusId;
    }
  }, [currentFocusId]);

  useEffect(() => {
    if (!isMainContentFocusId(currentFocusId)) {
      return;
    }

    lastMainContentFocusIdRef.current = currentFocusId;
  }, [currentFocusId, isMainContentFocusId]);

  useEffect(
    () => () => {
      if (descriptionScrollAnimationFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(
          descriptionScrollAnimationFrameRef.current
        );
      }
    },
    []
  );

  useEffect(() => {
    const descriptionContainer = descriptionContainerRef.current;
    const pageElement = pageRef.current;

    if (!descriptionContainer || !pageElement) {
      return;
    }

    const videos = Array.from(descriptionContainer.querySelectorAll("video"));

    if (videos.length === 0) {
      return;
    }

    videos.forEach((video) => {
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("muted", "");
      video.setAttribute("playsinline", "");
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!(entry.target instanceof HTMLVideoElement)) {
            return;
          }

          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            entry.target.play().catch(() => {});
          } else {
            entry.target.pause();
          }
        });
      },
      {
        root: pageElement,
        threshold: [0, 0.5, 0.75],
      }
    );

    videos.forEach((video) => observer.observe(video));

    return () => {
      observer.disconnect();
      videos.forEach((video) => video.pause());
    };
  }, [descriptionBlocks]);

  if (isLoading || !shopDetails) {
    return (
      <VerticalFocusGroup regionId={GAME_PAGE_REGION_ID} asChild>
        <div className="game-page">
          <p style={{ color: "white" }}>Loading...</p>
        </div>
      </VerticalFocusGroup>
    );
  }

  return (
    <VerticalFocusGroup regionId={GAME_PAGE_REGION_ID} asChild>
      <div ref={pageRef} className="game-page">
        <EpicCloudSaveConflictModal
          game={epicSaveConflict}
          isGameRunning={isGameRunning}
          onClose={() => setEpicSaveConflict(null)}
        />
        <Modal
          visible={showStoreSelection}
          title={t("choose_game_store", { ns: "game_details" })}
          onClose={() => setShowStoreSelection(false)}
        >
          <HorizontalFocusGroup>
            {installedMembers.map((member) => (
              <Button
                key={member.id}
                variant="primary"
                onClick={() =>
                  member.shop === "epic"
                    ? playEpicMember(member)
                    : void launchMember(member)
                }
              >
                {t(member.shop === "steam" ? "play_on_steam" : "play_on_epic", {
                  ns: "game_details",
                })}
              </Button>
            ))}
          </HorizontalFocusGroup>
        </Modal>
        <Modal
          visible={showEpicUpdate}
          title={t(
            epicUpdateInterrupted ? "epic_update_resume" : "epic_update",
            { ns: "game_details" }
          )}
          description={
            epicUpdate.update?.publishedVersion
              ? t("epic_update_available", {
                  ns: "game_details",
                  version: epicUpdate.update.publishedVersion,
                })
              : undefined
          }
          onClose={() => setShowEpicUpdate(false)}
        >
          <HorizontalFocusGroup>
            {epicUpdateInterrupted ? (
              <Button
                variant="primary"
                disabled={epicUpdate.starting}
                onClick={() => void resumeEpicUpdate()}
              >
                {t("epic_update_resume", { ns: "game_details" })}
              </Button>
            ) : (
              <>
                <Button
                  variant="primary"
                  disabled={epicUpdate.starting}
                  onClick={() => void startEpicUpdate()}
                >
                  {t("epic_update", { ns: "game_details" })}
                </Button>
                <Button
                  variant="secondary"
                  disabled={epicUpdate.starting}
                  onClick={() => {
                    setShowEpicUpdate(false);
                    const member = installedEpicMember ?? game;
                    if (member) void launchMember(member, false, false, true);
                  }}
                >
                  {t("epic_play_without_update", { ns: "game_details" })}
                </Button>
              </>
            )}
          </HorizontalFocusGroup>
        </Modal>
        <Modal
          visible={!!localSaveRetry}
          title={t(
            canRetryLocalSaves
              ? "epic_play_local_saves"
              : "epic_play_offline_title",
            { ns: "game_details" }
          )}
          description={t(
            canRetryLocalSaves
              ? "epic_play_local_saves_description"
              : "epic_play_offline_description",
            { ns: "game_details" }
          )}
          onClose={() => setLocalSaveRetry(null)}
        >
          <HorizontalFocusGroup>
            {canRetryLocalSaves && (
              <Button
                variant="primary"
                onClick={() => {
                  if (localSaveRetry)
                    void launchMember(
                      localSaveRetry.member,
                      true,
                      false,
                      localSaveRetry.skipUpdateCheck
                    );
                }}
              >
                {t("epic_play_local_saves", { ns: "game_details" })}
              </Button>
            )}
            {canRetryOffline && (
              <Button
                variant="secondary"
                onClick={() => {
                  if (localSaveRetry)
                    void launchMember(localSaveRetry.member, false, true);
                }}
              >
                {t("epic_play_offline", { ns: "game_details" })}
              </Button>
            )}
          </HorizontalFocusGroup>
        </Modal>
        <BigPictureCloudSaveProvider
          objectId={game?.objectId ?? objectId!}
          shop={game?.shop ?? shop!}
          platform={game?.platform}
          hasExecutablePath={
            game ? hasCloudSaveExecutableSelection(game) : false
          }
          isGameRunning={isGameRunning}
          onSelectExecutable={() => setIsGameSettingsModalOpen(true)}
        >
          <Hero
            shopDetails={shopDetails}
            game={presentationGame ?? game}
            downloadGame={downloadGame}
            isGameRunning={isGameRunning}
            isFavorite={presentationGame?.favorite ?? game?.favorite ?? false}
            toggleFavorite={toggleFavorite}
            isBacklog={presentationGame?.backlog ?? game?.backlog ?? false}
            toggleBacklog={toggleBacklog}
            onPlay={handlePlayGame}
            onDownload={handleOpenDownloadModal}
            onPortGame={
              game && (game.shop === "switch1" || game.shop === "switch2")
                ? () => setIsSwitchPortModalOpen(true)
                : undefined
            }
            installStep={installStep}
            installerProgress={installerProgress}
            onInstall={() => void handleInstall()}
            onExtract={() => void handleExtract()}
            onSelectExecutable={handleSelectExecutable}
            onAddToLibrary={handleAddToLibrary}
            onOpenDownloadOptions={handleOpenDownloadModal}
            onOpenSettings={() => setIsGameSettingsModalOpen(true)}
            onClose={closeGame}
            isAddingToLibrary={isAddingToLibrary}
            canAddToLibrary={canAddToLibrary}
            achievementsCount={
              achievements.length > 0
                ? {
                    unlocked: achievements.filter((item) => item.unlocked)
                      .length,
                    total: achievements.length,
                  }
                : null
            }
            metacriticScore={!isCustomGame ? metacriticScore : null}
            onOpenAchievements={
              (game?.shop ?? shop) && (game?.objectId ?? objectId)
                ? () =>
                    navigate(
                      getBigPictureGameAchievementsPath({
                        shop: (game?.shop ?? shop)!,
                        objectId: (game?.objectId ?? objectId)!,
                      })
                    )
                : undefined
            }
            downNavigationTarget={contentBelowHeroTarget}
            sidebarEntryTarget={sidebarEntryTarget}
          />
          {game && launchSettings && customizationSettings && cloudSettings && (
            <GameSettingsModal
              visible={isGameSettingsModalOpen}
              game={game}
              removeFilesGame={presentationGame ?? game}
              launchSettings={launchSettings}
              customizationSettings={customizationSettings}
              cloudSettings={cloudSettings}
              onClose={() => setIsGameSettingsModalOpen(false)}
            />
          )}
        </BigPictureCloudSaveProvider>

        <section className="game-page__content">
          <PlaytimeBar
            game={game}
            presentationGame={presentationGame}
            isGameRunning={isGameRunning}
            runningSessionDurationInMillis={runningSessionDurationInMillis}
          />
          <EpicCloudSaves game={epicMember} isGameRunning={isGameRunning} />

          <div className="game-page__main-layout">
            <div className="game-page__main-column">
              <ScreenshotCarousel
                videos={shopDetails.movies ?? []}
                screenshots={shopDetails.screenshots ?? []}
                onActiveItemChange={setActiveMediaItemId}
                nextContentEntryTarget={
                  descriptionEntryTarget ??
                  similarGamesEntryTarget ??
                  commentsEntryTarget
                }
                sidebarEntryTarget={sidebarStatsEntryTarget}
              />

              {hasDescription && (
                <VerticalFocusGroup
                  regionId={GAME_DESCRIPTION_REGION_ID}
                  className="game-page__detailed-description-region"
                >
                  <FocusItem
                    id={GAME_DESCRIPTION_BODY_ID}
                    navigationOverrides={{
                      left: getItemFocusTarget(
                        BIG_PICTURE_SIDEBAR_ITEM_IDS.home
                      ),
                      right: bodyRightNavigationTarget,
                      up: { type: "block" },
                      down: { type: "block" },
                    }}
                    asChild
                  >
                    <div
                      ref={descriptionContainerRef}
                      className="game-page__detailed-description"
                      data-suppress-navigation-autoscroll="true"
                    >
                      {descriptionBlocks.map((block, index) => (
                        <div
                          key={`description-block-${index}`} // NOSONAR
                          className="game-page__detailed-description-block"
                        >
                          <div
                            className="game-page__detailed-description-block-content"
                            dangerouslySetInnerHTML={{
                              __html: block,
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </FocusItem>

                  <FocusItem
                    id={GAME_DESCRIPTION_BOTTOM_ENTRY_ID}
                    navigationOverrides={{
                      left: getItemFocusTarget(
                        BIG_PICTURE_SIDEBAR_ITEM_IDS.home
                      ),
                      right: bodyRightNavigationTarget,
                      up: { type: "block" },
                      down: { type: "block" },
                    }}
                    asChild
                  >
                    <div
                      className="game-page__detailed-description-bottom-entry"
                      data-suppress-navigation-autoscroll="true"
                      aria-hidden="true"
                    />
                  </FocusItem>
                </VerticalFocusGroup>
              )}

              {shouldRenderSimilarGames ? (
                <>
                  <Divider />
                  <div className="game-page__similar-games">
                    {similarGamesSectionState === "loading" ? (
                      <SimilarGamesSkeleton limit={SIMILAR_GAMES_LIMIT} title={t("similar_games")} />
                    ) : null}
                    {similarGamesSectionState === "empty" ? (
                      <SimilarGamesEmptyState
                        title={t("similar_games")}
                        message={t("no_similar_games")}
                      />
                    ) : null}
                    {similarGamesSectionState === "ready" ? (
                      <FocusCarousel
                        title={t("similar_games")}
                        cardVariant="vertical"
                        games={similarCarouselGames}
                        regionId={GAME_SIMILAR_GAMES_REGION_ID}
                        getItemId={getSimilarGameItemId}
                        getItemNavigationOverrides={
                          getSimilarGameNavigationOverrides
                        }
                        onItemActivate={(similarGame) =>
                          navigate(getBigPictureGameDetailsPath(similarGame))
                        }
                        showRightFade
                      />
                    ) : null}
                  </div>
                </>
              ) : null}

              {!isCustomGame && (
                <>
                  <Divider />

                  <MacCompatibilitySection
                    gameTitle={game?.title ?? ""}
                    shop={game?.shop ?? shop}
                    objectId={game?.objectId ?? objectId}
                    game={game}
                  />

                  {availableMods.length > 0 && shop && objectId && (
                    <>
                      <Divider />
                      <section className="game-page__sidebar-section">
                        <div className="game-page__stats-title" style={{ marginBottom: 12 }}>
                          <Typography>Mods ({availableMods.length})</Typography>
                        </div>
                        <GameModsTab
                          shop={game?.shop ?? shop}
                          objectId={game?.objectId ?? objectId}
                          mods={availableMods}
                          isLoading={loadingMods}
                          onRefresh={() => void loadCompatibleMods()}
                          onModsChange={setAvailableMods}
                        />
                      </section>
                    </>
                  )}

                  <Divider />

                  <GameReviews
                    shop={game?.shop ?? shop!}
                    objectId={game?.objectId ?? objectId!}
                    topNavigationTarget={commentsTopNavigationTarget}
                    onHasNavigableActionsChange={setHasNavigableComments}
                  />
                </>
              )}
            </div>

            <VerticalFocusGroup regionId={GAME_SIDEBAR_REGION_ID} asChild>
              <div className="game-page__sidebar">
                {globalThis.window.electron.platform === "darwin" &&
                (game?.shop ?? shop) &&
                ["steam", "epic", "gog", "custom"].includes(
                  (game?.shop ?? shop) as string
                ) ? (
                  <RedWineSidebarSection
                    shop={(game?.shop ?? shop)!}
                    objectId={(game?.objectId ?? objectId)!}
                    game={game}
                    pcRequirements={shopDetails?.pc_requirements}
                    focusNavigationOrder={0}
                    focusNavigationOverrides={
                      sidebarCarouselNavigationOverrides
                    }
                  />
                ) : null}

                {(howLongToBeat?.length ?? 0) > 0 && (
                  <HowLongToBeatBox
                    howLongToBeat={howLongToBeat ?? []}
                    focusId={GAME_SIDEBAR_HLTB_ID}
                    focusNavigationOrder={1}
                    focusNavigationOverrides={
                      sidebarCarouselNavigationOverrides
                    }
                  />
                )}

                {shouldShowProtonSection && (
                  <ProtonDBSection
                    protonDBData={protonDBData}
                    focusId={GAME_SIDEBAR_PROTONDB_ID}
                    focusNavigationOrder={2}
                    focusNavigationOverrides={
                      sidebarCarouselNavigationOverrides
                    }
                  />
                )}

                {shopDetails && (
                  <GamePlayModesBox
                    shopDetails={shopDetails}
                    focusId={GAME_SIDEBAR_PLAY_MODES_ID}
                    focusNavigationOrder={3}
                    focusNavigationOverrides={
                      sidebarCarouselNavigationOverrides
                    }
                  />
                )}

                <ControllerSupportBox
                  shop={catalogueGame.shop}
                  shopDetails={shopDetails}
                  focusId={GAME_SIDEBAR_CONTROLLER_SUPPORT_ID}
                  focusNavigationOrder={4}
                  focusNavigationOverrides={sidebarCarouselNavigationOverrides}
                />

                {!isLaunchboxGame && !isCustomGame ? ( // NOSONAR
                  <RequirementsToPlay
                    shopDetails={shopDetails}
                    focusId={GAME_SIDEBAR_REQUIREMENTS_ID}
                    focusNavigationOrder={5}
                    focusNavigationOverrides={
                      sidebarCarouselNavigationOverrides
                    }
                  />
                ) : null}

                <SupportedLanguages
                  shopDetails={shopDetails}
                  focusId={GAME_SIDEBAR_LANGUAGES_ID}
                  focusNavigationOrder={6}
                  focusNavigationOverrides={sidebarCarouselNavigationOverrides}
                />

                <FocusItem
                  id={GAME_SIDEBAR_METADATA_ID}
                  navigationOrder={7}
                  navigationOverrides={sidebarLanguagesNavigationOverrides}
                  asChild
                >
                  <section
                    className="game-page__sidebar-section game-page__metadata"
                    aria-label="Detalhes"
                  >
                    <div className="game-page__stats-title">
                      <Typography>Detalhes</Typography>
                    </div>
                    <div className="game-page__metadata-row">
                      <Typography className="game-page__metadata-label">
                        Console
                      </Typography>
                      <Typography className="game-page__metadata-value">
                        {(game?.shop ?? shop) === "mac_native"
                          ? "macOS Nativo"
                          : (game?.shop ?? shop) === "switch1"
                            ? "Nintendo Switch 1"
                            : (game?.shop ?? shop) === "switch2"
                              ? "Nintendo Switch 2"
                              : (game?.shop ?? shop) === "xbox"
                                ? "Xbox Cloud Gaming"
                                : (game?.shop ?? shop) === "luna"
                                  ? "Amazon Luna"
                                  : (game?.shop ?? shop) === "geforce_now"
                                    ? "NVIDIA GeForce NOW"
                                    : (game?.shop ?? shop) === "launchbox"
                                    ? "Cerberus Classics"
                                    : "Windows (BloodWine)"}
                      </Typography>
                    </div>
                    <div className="game-page__metadata-row">
                      <Typography className="game-page__metadata-label">
                        Status
                      </Typography>
                      <Typography className="game-page__metadata-value">
                        {game?.executablePath
                          ? "Instalado"
                          : game
                            ? "Na Biblioteca"
                            : "Disponível no Catálogo"}
                      </Typography>
                    </div>
                    {isLaunchboxGame && shopDetails.platform ? (
                      <div className="game-page__metadata-row">
                        <Typography className="game-page__metadata-label">
                          Platform
                        </Typography>
                        <Typography className="game-page__metadata-value">
                          {shopDetails.platform}
                        </Typography>
                      </div>
                    ) : null}

                    {isLaunchboxGame && shopGenres.length > 0 ? (
                      <div className="game-page__metadata-row">
                        <Typography className="game-page__metadata-label">
                          Genres
                        </Typography>
                        <Typography className="game-page__metadata-value">
                          {shopGenres.join(", ")}
                        </Typography>
                      </div>
                    ) : null}

                    {isLaunchboxGame && launchboxRegions.length > 0 ? (
                      <div className="game-page__metadata-row">
                        <Typography className="game-page__metadata-label">
                          Regions
                        </Typography>
                        <div className="game-page__metadata-flags">
                          {launchboxRegions.map((region) => (
                            <img
                              key={region}
                              src={getSkuRegionFlag(region)}
                              alt={REGION_LABELS[region]}
                              title={REGION_LABELS[region]}
                              className="game-page__metadata-flag"
                            />
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {developer && (
                      <div className="game-page__metadata-row">
                        <Typography className="game-page__metadata-label">
                          Developed by
                        </Typography>
                        <Typography className="game-page__metadata-value">
                          {developer}
                        </Typography>
                      </div>
                    )}

                    {publisher && (
                      <div className="game-page__metadata-row">
                        <Typography className="game-page__metadata-label">
                          Published by
                        </Typography>
                        <Typography className="game-page__metadata-value">
                          {publisher}
                        </Typography>
                      </div>
                    )}

                    {releaseDate && (
                      <div className="game-page__metadata-row">
                        <Typography className="game-page__metadata-label">
                          Release Date
                        </Typography>
                        <Typography className="game-page__metadata-value">
                          {releaseDate}
                        </Typography>
                      </div>
                    )}
                  </section>
                </FocusItem>
              </div>
            </VerticalFocusGroup>
          </div>
        </section>

        <DownloadGameModal
          visible={isDownloadModalOpen}
          onClose={handleCloseDownloadModal}
          game={{
            objectId: downloadGame?.objectId ?? game?.objectId ?? objectId!,
            shop: downloadGame?.shop ?? game?.shop ?? shop!,
            title: resolvedGameTitle,
            iconUrl: preferredAssets.iconUrl,
            downloadSources:
              preferredAssets.downloadSources || game?.downloadSources,
            libraryHeroImageUrl: preferredAssets.heroSrc || null,
            libraryImageUrl: preferredAssets.libraryImageUrl,
            coverImageUrl:
              preferredAssets.coverSrc || preferredAssets.iconSrc || null,
          }}
        />

        {game && (game.shop === "switch1" || game.shop === "switch2") ? (
          <SwitchPortModal
            visible={isSwitchPortModalOpen}
            game={game}
            onClose={() => setIsSwitchPortModalOpen(false)}
          />
        ) : null}

        <ExecutablePickerModal
          target={executablePickerTarget}
          onClose={handleCloseExecutablePicker}
          onSaved={handleExecutableSaved}
        />

        {game?.shop === "launchbox" ? (
          <DiscSelectionModal
            visible={isDiscSelectionModalOpen}
            coverImage={
              preferredAssets.heroSrc ||
              preferredAssets.landscapeSrc ||
              preferredAssets.iconSrc ||
              undefined
            }
            discs={game.discs ?? []}
            defaultDiscPath={game.selectedDiscPath ?? null}
            defaultDontAsk={Boolean(game.dontAskDiscSelection)}
            onClose={() => setIsDiscSelectionModalOpen(false)}
            onConfirm={handleDiscSelectionConfirm}
          />
        ) : null}

        <ConfirmationModal
          visible={pendingClassicsLaunch !== null}
          title="RPCS3 is already running"
          description="Close the current RPCS3 session before launching this game, or force Cerberus to start it again."
          confirmLabel="Launch Anyway"
          onClose={() => setPendingClassicsLaunch(null)}
          onConfirm={async () => {
            const pending = pendingClassicsLaunch;
            setPendingClassicsLaunch(null);

            if (pending) {
              await launchClassicsWithErrorHandling(pending.discPath, true);
            }
          }}
        />
      </div>
    </VerticalFocusGroup>
  );
}
