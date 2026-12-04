import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { getInstallerOpenError, type LibraryGame } from "@types";
import { Downloader, getFinishedDownloadStep } from "@shared";
import { useInstallerAvailability } from "@renderer/hooks/use-installer-availability";
import { SwitchPortModal } from "@renderer/pages/game-details/modals/switch-port-modal/switch-port-modal";
import { BigPictureWebDownloadsSection } from "../../components/pages/downloads/web-downloads-section";
import {
  ArchiveIcon,
  DownloadSimpleIcon,
  FileIcon,
  HourglassIcon,
  PlayIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { type FocusItemActions } from "../../types";
import {
  useBigPictureRunningGames,
  useBigPictureToast,
  useNavigation,
  useNavigationScreenActions,
} from "../../hooks";
import { BIG_PICTURE_HEADER_REGION_ID } from "../../layout";
import {
  ContextMenu,
  type ContextMenuItem,
  DownloadsGameCard,
  DownloadsHero,
  DownloadsNetworkStats,
  DownloadsProgressStats,
  Typography,
  VerticalFocusGroup,
} from "../../components";
import { DOWNLOADS_PAGE_REGION_ID } from "../../components/pages/downloads/navigation";
import {
  useDownloadsHeroDisplayState,
  type DownloadsHeroSnapshot,
} from "../../components/pages/downloads/hero/use-downloads-hero-visual-state";
import {
  getDownloadCoverImageUrl,
  getDownloadLogoImageUrl,
  useBigPictureDownloadsPageData,
  type BigPictureDownloadsNetworkStats,
  type BigPictureDownloadListItem,
} from "./use-big-picture-downloads-page-data";
import { useNavigationSnapshot } from "../../stores";
import {
  ConfirmationModal,
  ExecutablePickerModal,
  type ExecutablePickerTarget,
} from "../../components/modals";
import { useLibraryLaunchGame } from "../../components/pages/library";

import "./downloads.scss";

import {
  DOWNLOADS_REGION_NAVIGATION_ORDER,
  DRAG_EDGE_SCROLL_MAX_STEP_PX,
  DRAG_EDGE_SCROLL_MIN_STEP_PX,
  DRAG_EDGE_SCROLL_ZONE_PX,
  MOVE_MODE_CROSS_SECTION_CENTER_THRESHOLD,
  cx,
  noop,
  type DownloadMenuState,
  type DownloadSection,
  type DragPlacement,
  type DragSourceData,
  type DragTarget,
  type MoveModeState,
  type OptimisticCommitState,
  type PreviewLayoutState,
  type PreviewPlacement,
} from "./downloads-types";
import {
  applyPreviewPlacementToMoveModeState,
  areIdListsEqual,
  arePreviewLayoutsEqual,
  areTargetsEqual,
  buildPreviewLayoutState,
  clamp,
  getDragTargetFromData,
  getNextMoveTarget,
  getPreviewPlacement,
  getPreviewPlacementKey,
  getReorderedTargetIndex,
  getTargetForPlacement,
  isDragSourceData,
} from "./downloads-layout-helpers";
import {
  buildDownloadsMainNavigationOverrides,
  getDownloadMainFocusId,
  getDownloadMenuPosition,
  getDownloadOptionsActionFocusId,
  getDownloadPrimaryActionFocusId,
  getDragTargetFromPoint,
  getHeroPrimaryFocusId,
  getNextFocusIdInSection,
  getRepresentativeFocusIdForMoveTarget,
  getRepresentativeFocusIdForPlacement,
  resolvePreviewTargetElement,
  scrollPreviewTargetIntoView,
} from "./downloads-focus-scroll";
import {
  Section,
  buildPreviewHeroItemFromListItem,
  buildPreviewRowItemFromActive,
  buildPreviewRowItemFromListItem,
} from "./downloads-preview-builders";

export default function Downloads() {
  const navigate = useNavigate();
  const { t } = useTranslation("downloads");
  const { setFocus } = useNavigation();
  const { currentFocusId, nodes } = useNavigationSnapshot();
  const {
    activeDownload,
    networkStats,
    queuedDownloads,
    pausedDownloads,
    completedDownloads,
    hasDownloads,
    pauseDownload: pauseDownloadNow,
    getPauseWarning,
    resumeDownload,
    startNow,
    sendToQueue,
    moveToPaused: moveToPausedNow,
    cancelDownload,
    removeDownload,
    moveQueuedDownload,
    setQueuedDownloadPosition,
    setPausedDownloadPosition,
    pauseSeeding,
    resumeSeeding,
  } = useBigPictureDownloadsPageData();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const previousMoveModePlacementKindRef = useRef<
    PreviewPlacement["kind"] | null
  >(null);
  const suppressOpenRef = useRef(false);
  const dragPointerRef = useRef<{ x: number; y: number } | null>(null);
  const dragEdgeScrollFrameRef = useRef<number | null>(null);
  const dragSourceRef = useRef<DragSourceData | null>(null);
  const lastDragAssistTargetRef = useRef<DragTarget | null>(null);
  const updateMouseDragPreviewRef = useRef<
    ((source: DragSourceData, target: DragTarget | null) => void) | null
  >(null);
  const [dragSource, setDragSource] = useState<DragSourceData | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [dragPreviewState, setDragPreviewState] =
    useState<PreviewLayoutState | null>(null);
  const [moveMode, setMoveMode] = useState<MoveModeState | null>(null);
  const [optimisticCommitState, setOptimisticCommitState] =
    useState<OptimisticCommitState | null>(null);
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const [pauseWarningRequest, setPauseWarningRequest] = useState<{
    game: LibraryGame;
    action: "pause" | "move";
    targetIndex?: number;
  } | null>(null);
  const pauseDownload = useCallback(
    async (game: LibraryGame) => {
      if (await getPauseWarning(game)) {
        setOptimisticCommitState(null);
        setPauseWarningRequest({ game, action: "pause" });
        return;
      }
      await pauseDownloadNow(game);
    },
    [getPauseWarning, pauseDownloadNow]
  );
  const moveToPaused = useCallback(
    async (game: LibraryGame, targetIndex?: number) => {
      if (await getPauseWarning(game)) {
        setOptimisticCommitState(null);
        setPauseWarningRequest({ game, action: "move", targetIndex });
        return;
      }
      await moveToPausedNow(game, targetIndex);
    },
    [getPauseWarning, moveToPausedNow]
  );
  const confirmPause = useCallback(async () => {
    const request = pauseWarningRequest;
    setPauseWarningRequest(null);
    if (!request) return;
    if (request.action === "pause") {
      await pauseDownloadNow(request.game, true);
    } else {
      await moveToPausedNow(request.game, request.targetIndex, true);
    }
  }, [moveToPausedNow, pauseDownloadNow, pauseWarningRequest]);
  const [menuState, setMenuState] = useState<DownloadMenuState>({
    item: null,
    section: null,
    position: { x: 0, y: 0 },
    restoreFocusId: null,
    visible: false,
  });
  const currentFocusRegionId = useMemo(() => {
    if (!currentFocusId) return null;

    return nodes.find((node) => node.id === currentFocusId)?.regionId ?? null;
  }, [currentFocusId, nodes]);

  const queuedById = useMemo(
    () => new Map(queuedDownloads.map((item) => [item.id, item])),
    [queuedDownloads]
  );
  const pausedById = useMemo(
    () => new Map(pausedDownloads.map((item) => [item.id, item])),
    [pausedDownloads]
  );
  const activePreviewQueueItem = useMemo(
    () =>
      activeDownload
        ? buildPreviewRowItemFromActive(activeDownload, "queue")
        : null,
    [activeDownload]
  );
  const activePreviewPausedItem = useMemo(
    () =>
      activeDownload
        ? buildPreviewRowItemFromActive(activeDownload, "paused")
        : null,
    [activeDownload]
  );

  const canPromoteToHero = !activeDownload || activeDownload.canPromoteToHero;
  const interactionsLocked = Boolean(moveMode);

  const { showErrorToast, showSuccessToast } = useBigPictureToast();
  const [isTorrentFileDragOver, setIsTorrentFileDragOver] = useState(false);

  const handleTorrentFileDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (!event.dataTransfer?.types?.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      if (!isTorrentFileDragOver) {
        setIsTorrentFileDragOver(true);
      }
    },
    [isTorrentFileDragOver]
  );

  const handleTorrentFileDragLeave = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
        return;
      }
      setIsTorrentFileDragOver(false);
    },
    []
  );

  const handleTorrentFileDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (!event.dataTransfer?.files?.length) return;
      event.preventDefault();
      setIsTorrentFileDragOver(false);

      const files = Array.from(event.dataTransfer.files);
      const torrentFiles = files.filter((file) =>
        file.name.toLowerCase().endsWith(".torrent")
      );
      if (torrentFiles.length === 0) {
        showErrorToast("Arraste apenas arquivos .torrent para iniciar o download.");
        return;
      }

      void (async () => {
        for (const file of torrentFiles) {
          const filePath = globalThis.window.electron.getPathForFile(file);
          if (!filePath) {
            showErrorToast(`Não foi possível ler o caminho de ${file.name}.`);
            continue;
          }
          const res =
            await globalThis.window.electron.startTorrentFileDownload(filePath);
          if (res.ok) {
            showSuccessToast(
              `Download iniciado: ${res.title || file.name}`
            );
          } else {
            showErrorToast(
              res.error || `Erro ao iniciar download de ${file.name}.`
            );
          }
        }
        globalThis.window.dispatchEvent(new Event("library-update"));
      })();
    },
    [showErrorToast, showSuccessToast]
  );
  const launchGame = useLibraryLaunchGame(noop);
  const runningGamesById = useBigPictureRunningGames();
  const installerAvailability = useInstallerAvailability(
    completedDownloads.map((item) => item.game)
  );
  const [executablePickerTarget, setExecutablePickerTarget] =
    useState<ExecutablePickerTarget | null>(null);
  const [portModalGame, setPortModalGame] = useState<LibraryGame | null>(null);

  const runInstaller = useCallback(
    async (game: LibraryGame) => {
      const result = await globalThis.window.electron
        .openGameInstaller(game.shop, game.objectId)
        .catch(() => "failed" as const);
      const error = getInstallerOpenError(result);
      if (error) showErrorToast(t(error));
    },
    [showErrorToast, t]
  );

  const getCompletedAction = useCallback(
    (
      game: LibraryGame
    ): {
      label: string;
      icon: ReactNode;
      run: () => void;
      disabled?: boolean;
    } | null => {
      const isSwitchGame = game.shop === "switch1" || game.shop === "switch2";
      if (
        !game.executablePath &&
        !isSwitchGame &&
        !(game.id in installerAvailability)
      ) {
        return null;
      }

      const step = getFinishedDownloadStep(
        game,
        installerAvailability[game.id] === true
      );

      if (step === "port") {
        return {
          label: "Portar Jogo",
          icon: <DownloadSimpleIcon size={22} />,
          run: () => setPortModalGame(game),
        };
      }

      if (step === "play" && runningGamesById[game.id]) {
        return {
          label: t("close", { ns: "game_details" }),
          icon: <XCircleIcon size={22} />,
          run: () =>
            void globalThis.window.electron.closeGame(game.shop, game.objectId),
        };
      }

      if (step === "play") {
        return {
          label: t("play", { ns: "game_details" }),
          icon: <PlayIcon size={22} weight="fill" />,
          run: () => void launchGame(game),
        };
      }

      if (step === "extract") {
        return {
          label: t("extract"),
          icon: <ArchiveIcon size={22} />,
          run: () => {
            void globalThis.window.electron
              .extractGameDownload(game.shop, game.objectId)
              .then(() =>
                globalThis.window.dispatchEvent(new Event("library-update"))
              );
          },
        };
      }

      if (step === "installing") {
        return {
          label: t("installing"),
          icon: <HourglassIcon size={22} />,
          run: () => undefined,
          disabled: true,
        };
      }

      if (step === "install") {
        return {
          label: t("install"),
          icon: <DownloadSimpleIcon size={22} />,
          run: () => void runInstaller(game),
        };
      }

      if (step === "select-executable") {
        return {
          label: t("select_executable"),
          icon: <FileIcon size={22} />,
          run: () =>
            setExecutablePickerTarget({
              shop: game.shop,
              objectId: game.objectId,
            }),
        };
      }

      return null;
    },
    [
      installerAvailability,
      launchGame,
      navigate,
      runInstaller,
      runningGamesById,
      t,
    ]
  );
  const previewLayoutState =
    moveMode ?? dragPreviewState ?? optimisticCommitState?.layout ?? null;
  const stopDragEdgeAutoScroll = useCallback(() => {
    if (dragEdgeScrollFrameRef.current !== null) {
      globalThis.window.cancelAnimationFrame(dragEdgeScrollFrameRef.current);
      dragEdgeScrollFrameRef.current = null;
    }

    dragPointerRef.current = null;
    lastDragAssistTargetRef.current = null;
  }, []);

  const scrollHeroTargetIntoViewForDrag = useCallback(
    (container: HTMLElement) => {
      const heroTarget = container.querySelector<HTMLElement>(
        "[data-download-drop-target='hero']"
      );
      if (!heroTarget) return;

      scrollPreviewTargetIntoView(container, heroTarget, "prefer-center");
    },
    []
  );

  const maybeRunHeroDragAssist = useCallback(
    (target: DragTarget | null) => {
      if (target?.kind !== "hero") {
        lastDragAssistTargetRef.current = target;
        return;
      }

      const previousTarget = lastDragAssistTargetRef.current;
      const isNewHeroTarget = previousTarget?.kind !== "hero";
      lastDragAssistTargetRef.current = target;

      if (!isNewHeroTarget) return;

      const container = pageRef.current;
      if (!container || !dragSourceRef.current) return;

      scrollHeroTargetIntoViewForDrag(container);
    },
    [scrollHeroTargetIntoViewForDrag]
  );

  const runDragEdgeAutoScroll = useCallback(() => {
    const container = pageRef.current;
    const pointer = dragPointerRef.current;

    if (!container || !pointer || !dragSourceRef.current) {
      dragEdgeScrollFrameRef.current = null;
      return;
    }

    const rect = container.getBoundingClientRect();
    const topZone = rect.top + DRAG_EDGE_SCROLL_ZONE_PX;
    const bottomZone = rect.bottom - DRAG_EDGE_SCROLL_ZONE_PX;
    let delta = 0;

    if (pointer.y < topZone) {
      const intensity = clamp(
        (topZone - pointer.y) / DRAG_EDGE_SCROLL_ZONE_PX,
        0,
        1
      );
      delta = -Math.max(
        DRAG_EDGE_SCROLL_MIN_STEP_PX,
        DRAG_EDGE_SCROLL_MAX_STEP_PX * intensity
      );
    } else if (pointer.y > bottomZone) {
      const intensity = clamp(
        (pointer.y - bottomZone) / DRAG_EDGE_SCROLL_ZONE_PX,
        0,
        1
      );
      delta = Math.max(
        DRAG_EDGE_SCROLL_MIN_STEP_PX,
        DRAG_EDGE_SCROLL_MAX_STEP_PX * intensity
      );
    }

    if (delta === 0) {
      dragEdgeScrollFrameRef.current = null;
      return;
    }

    const maxScrollTop = Math.max(
      0,
      container.scrollHeight - container.clientHeight
    );
    const nextScrollTop = clamp(container.scrollTop + delta, 0, maxScrollTop);

    if (nextScrollTop === container.scrollTop) {
      dragEdgeScrollFrameRef.current = null;
      return;
    }

    container.scrollTop = nextScrollTop;

    const nextTarget = getDragTargetFromPoint(container, pointer.x, pointer.y);
    maybeRunHeroDragAssist(nextTarget);
    updateMouseDragPreviewRef.current?.(dragSourceRef.current, nextTarget);

    dragEdgeScrollFrameRef.current = globalThis.window.requestAnimationFrame(
      runDragEdgeAutoScroll
    );
  }, [maybeRunHeroDragAssist]);

  const updateDragEdgeAutoScroll = useCallback(
    (pointer: { x: number; y: number } | null) => {
      if (!pointer) {
        stopDragEdgeAutoScroll();
        return;
      }

      dragPointerRef.current = pointer;

      if (dragEdgeScrollFrameRef.current !== null) {
        return;
      }

      dragEdgeScrollFrameRef.current = globalThis.window.requestAnimationFrame(
        runDragEdgeAutoScroll
      );
    },
    [runDragEdgeAutoScroll, stopDragEdgeAutoScroll]
  );

  const getGameById = useCallback(
    (gameId: string) => {
      if (activeDownload?.id === gameId) return activeDownload.game;

      return (
        queuedById.get(gameId)?.game ?? pausedById.get(gameId)?.game ?? null
      );
    },
    [activeDownload, pausedById, queuedById]
  );

  const getOriginalPlacement = useCallback(
    (gameId: string): DragPlacement | null => {
      if (activeDownload?.id === gameId) return "hero";
      if (queuedById.has(gameId)) return "queue";
      if (pausedById.has(gameId)) return "paused";
      return null;
    },
    [activeDownload?.id, pausedById, queuedById]
  );

  const commitPreviewPlacement = useCallback(
    async (
      gameId: string,
      sourcePlacement: DragPlacement,
      targetPlacement: PreviewPlacement
    ) => {
      const game = getGameById(gameId);
      if (!game) return;

      if (targetPlacement.kind === "hero") {
        if (sourcePlacement === "hero") return;
        await startNow(game);
        return;
      }

      if (targetPlacement.kind === "paused") {
        if (sourcePlacement === "paused") {
          const sourceIndex = pausedDownloads.findIndex(
            (item) => item.id === gameId
          );
          if (sourceIndex === -1 || targetPlacement.index === sourceIndex)
            return;

          await setPausedDownloadPosition(game, targetPlacement.index);
          return;
        }

        await moveToPaused(game, targetPlacement.index);
        return;
      }

      if (sourcePlacement === "queue") {
        const sourceIndex = queuedDownloads.findIndex(
          (item) => item.id === gameId
        );
        if (sourceIndex === -1 || targetPlacement.index === sourceIndex) return;

        await setQueuedDownloadPosition(game, targetPlacement.index);
        return;
      }

      await sendToQueue(game, targetPlacement.index);
    },
    [
      getGameById,
      moveToPaused,
      pausedDownloads,
      queuedDownloads,
      sendToQueue,
      setPausedDownloadPosition,
      setQueuedDownloadPosition,
      startNow,
    ]
  );

  const commitDragTarget = useCallback(
    async (
      gameId: string,
      sourcePlacement: DragPlacement,
      targetPlacement: DragTarget
    ) => {
      const game = getGameById(gameId);
      if (!game) return;

      if (targetPlacement.kind === "hero") {
        if (sourcePlacement === "hero") return;
        await startNow(game);
        return;
      }

      if (targetPlacement.kind === "paused") {
        if (sourcePlacement === "paused") {
          const sourceIndex = pausedDownloads.findIndex(
            (item) => item.id === gameId
          );
          if (sourceIndex === -1) return;

          const targetIndex = getReorderedTargetIndex(
            targetPlacement.index,
            sourceIndex
          );

          if (targetIndex === sourceIndex) return;

          await setPausedDownloadPosition(game, targetIndex);
          return;
        }

        await moveToPaused(game, targetPlacement.index);
        return;
      }

      if (sourcePlacement === "queue") {
        const sourceIndex = queuedDownloads.findIndex(
          (item) => item.id === gameId
        );
        if (sourceIndex === -1) return;

        const targetIndex = getReorderedTargetIndex(
          targetPlacement.index,
          sourceIndex
        );
        if (targetIndex === sourceIndex) return;

        await setQueuedDownloadPosition(game, targetIndex);
        return;
      }

      await sendToQueue(game, targetPlacement.index);
    },
    [
      getGameById,
      moveToPaused,
      pausedDownloads,
      queuedDownloads,
      sendToQueue,
      setPausedDownloadPosition,
      setQueuedDownloadPosition,
      startNow,
    ]
  );

  const getBasePreviewLayoutState = useCallback(
    (sourceGameId: string): PreviewLayoutState => ({
      sourceGameId,
      heroId: activeDownload?.id ?? null,
      queueIds: queuedDownloads.map((item) => item.id),
      pausedIds: pausedDownloads.map((item) => item.id),
    }),
    [activeDownload?.id, pausedDownloads, queuedDownloads]
  );

  const beginOptimisticCommit = useCallback(
    (
      sourceGameId: string,
      sourcePlacement: DragPlacement,
      targetPlacement: PreviewPlacement
    ) => {
      const layout = buildPreviewLayoutState(
        getBasePreviewLayoutState(sourceGameId),
        sourcePlacement,
        targetPlacement,
        canPromoteToHero
      );
      const finalPlacement = getPreviewPlacement(layout, sourceGameId);

      if (!finalPlacement) return null;

      setOptimisticCommitState({
        sourceGameId,
        sourcePlacement,
        targetPlacement: finalPlacement,
        layout,
      });
      setPendingFocusId(
        getRepresentativeFocusIdForMoveTarget(sourceGameId, finalPlacement)
      );

      return {
        layout,
        finalPlacement,
      };
    },
    [canPromoteToHero, getBasePreviewLayoutState]
  );

  const updateMouseDragPreview = useCallback(
    (source: DragSourceData, target: DragTarget | null) => {
      setDragTarget((current) =>
        areTargetsEqual(current, target) ? current : target
      );

      if (!target) {
        setDragPreviewState(null);
        return;
      }

      const nextPreviewState = buildPreviewLayoutState(
        getBasePreviewLayoutState(source.gameId),
        source.placement,
        target,
        canPromoteToHero
      );

      setDragPreviewState((current) =>
        arePreviewLayoutsEqual(current, nextPreviewState)
          ? current
          : nextPreviewState
      );
    },
    [canPromoteToHero, getBasePreviewLayoutState]
  );

  useEffect(() => {
    updateMouseDragPreviewRef.current = updateMouseDragPreview;
  }, [updateMouseDragPreview]);

  const renderedData = useMemo(() => {
    if (!previewLayoutState) {
      return {
        active: activeDownload,
        queued: queuedDownloads,
        paused: pausedDownloads,
      };
    }

    const getListItemForPlacement = (
      gameId: string,
      placement: "queue" | "paused"
    ) => {
      if (activeDownload?.id === gameId) {
        return placement === "queue"
          ? activePreviewQueueItem
          : activePreviewPausedItem;
      }

      const original = queuedById.get(gameId) ?? pausedById.get(gameId);

      if (!original) return null;

      return buildPreviewRowItemFromListItem(original, placement);
    };

    const previewActive =
      previewLayoutState.heroId == null
        ? null
        : previewLayoutState.heroId === activeDownload?.id
          ? activeDownload
          : (() => {
              const sourceItem =
                queuedById.get(previewLayoutState.heroId) ??
                pausedById.get(previewLayoutState.heroId);

              return sourceItem
                ? buildPreviewHeroItemFromListItem(sourceItem)
                : null;
            })();

    return {
      active: previewActive,
      queued: previewLayoutState.queueIds
        .map((gameId) => getListItemForPlacement(gameId, "queue"))
        .filter(Boolean) as BigPictureDownloadListItem[],
      paused: previewLayoutState.pausedIds
        .map((gameId) => getListItemForPlacement(gameId, "paused"))
        .filter(Boolean) as BigPictureDownloadListItem[],
    };
  }, [
    activeDownload,
    activePreviewPausedItem,
    activePreviewQueueItem,
    previewLayoutState,
    pausedById,
    pausedDownloads,
    queuedById,
    queuedDownloads,
  ]);

  const renderedActiveDownload = renderedData.active;
  const renderedQueuedDownloads = renderedData.queued;
  const renderedPausedDownloads = renderedData.paused;
  const isHeroOptimisticLoading =
    Boolean(optimisticCommitState) &&
    optimisticCommitState?.targetPlacement.kind === "hero" &&
    optimisticCommitState.sourceGameId === renderedActiveDownload?.id &&
    activeDownload?.id !== renderedActiveDownload?.id;
  const isHeroMovePreviewActive =
    (Boolean(moveMode) &&
      moveMode?.moveTarget.kind === "hero" &&
      moveMode?.sourcePlacement !== "hero") ||
    (Boolean(dragPreviewState) &&
      dragTarget?.kind === "hero" &&
      dragSource?.placement !== "hero");
  const neutralNetworkStats = useMemo<BigPictureDownloadsNetworkStats>(() => {
    const sampleCount = Math.max(networkStats.speedHistory.length, 1);

    return {
      speedLabel: "0 B/s",
      peakSpeedLabel: "0 B/s",
      speedHistory: Array.from({ length: sampleCount }, () => 0),
      speedHistoryLabels: Array.from({ length: sampleCount }, () => "0 B/s"),
      seeds: null,
      peers: null,
      showSeedsAndPeers: false,
    };
  }, [networkStats.speedHistory.length]);
  const targetActiveHeroSnapshot = useMemo<DownloadsHeroSnapshot | null>(() => {
    const sourceDownload =
      isHeroOptimisticLoading && renderedActiveDownload
        ? renderedActiveDownload
        : activeDownload;
    if (!sourceDownload) return null;

    const backgroundImageUrl = getDownloadCoverImageUrl(sourceDownload.game);
    const logoImageUrl = getDownloadLogoImageUrl(sourceDownload.game);

    return {
      id: sourceDownload.id,
      title: sourceDownload.title,
      href: sourceDownload.href,
      backgroundImageUrl,
      logoImageUrl,
      accentImageUrl: backgroundImageUrl,
      accentColor: null,
      pauseOrResumeLabel:
        sourceDownload.pauseOrResumeAction === "resume"
          ? "Resume Download"
          : "Pause Download",
      canPauseOrResume: isHeroOptimisticLoading
        ? false
        : (activeDownload?.canPauseOrResume ?? false),
      progressPanel: {
        title: isHeroOptimisticLoading
          ? "Starting Download"
          : sourceDownload.pauseOrResumeAction === "resume"
            ? "Paused Download"
            : "Download In Progress",
        progress: isHeroOptimisticLoading ? 0 : (activeDownload?.progress ?? 0),
        progressLabel: isHeroOptimisticLoading
          ? "0%"
          : (activeDownload?.progressLabel ?? "0%"),
        transferLabel: isHeroOptimisticLoading
          ? "-- / --"
          : (activeDownload?.transferLabel ?? "-- / --"),
        etaLabel: isHeroOptimisticLoading
          ? "--"
          : (activeDownload?.etaLabel ?? "--"),
      },
      networkPanel: {
        ...(isHeroOptimisticLoading ? neutralNetworkStats : networkStats),
        downloaderLabel: isHeroOptimisticLoading
          ? null
          : (activeDownload?.metaLabel ?? null),
      },
      mode: isHeroOptimisticLoading ? "preview" : "normal",
    };
  }, [
    activeDownload,
    isHeroOptimisticLoading,
    networkStats,
    neutralNetworkStats,
    renderedActiveDownload,
  ]);
  const targetPreviewHeroSnapshot =
    useMemo<DownloadsHeroSnapshot | null>(() => {
      if (!isHeroMovePreviewActive || !renderedActiveDownload) {
        return null;
      }

      const backgroundImageUrl = getDownloadCoverImageUrl(
        renderedActiveDownload.game
      );
      const logoImageUrl = getDownloadLogoImageUrl(renderedActiveDownload.game);

      return {
        id: renderedActiveDownload.id,
        title: renderedActiveDownload.title,
        href: renderedActiveDownload.href,
        backgroundImageUrl,
        logoImageUrl,
        accentImageUrl: backgroundImageUrl,
        accentColor: null,
        pauseOrResumeLabel: "Pause Download",
        canPauseOrResume: false,
        progressPanel: {
          title: "Move Preview",
          progress: 0,
          progressLabel: "0%",
          transferLabel: "-- / --",
          etaLabel: "--",
        },
        networkPanel: {
          ...neutralNetworkStats,
          downloaderLabel: null,
        },
        mode: "preview",
      };
    }, [isHeroMovePreviewActive, neutralNetworkStats, renderedActiveDownload]);
  const targetHeroSnapshot =
    targetPreviewHeroSnapshot ?? targetActiveHeroSnapshot;
  const {
    displayedSnapshot: displayedHeroSnapshot,
    backgroundLayers: heroBackgroundLayers,
    getLayerEventHandlers: getHeroLayerEventHandlers,
    isTransitioning: isHeroSnapshotTransitioning,
  } = useDownloadsHeroDisplayState(targetHeroSnapshot);
  const heroPanelState = displayedHeroSnapshot ?? null;
  const heroInteractionDisabled = Boolean(
    interactionsLocked ||
      isHeroSnapshotTransitioning ||
      displayedHeroSnapshot?.mode !== "normal"
  );
  const isHeroOptimisticCommitPending = Boolean(
    optimisticCommitState &&
      optimisticCommitState.targetPlacement.kind === "hero" &&
      (displayedHeroSnapshot?.id !== optimisticCommitState.sourceGameId ||
        displayedHeroSnapshot?.mode !== "normal" ||
        isHeroSnapshotTransitioning)
  );
  const mainNavigationOverridesByFocusId = useMemo(() => {
    const heroFocusIds = displayedHeroSnapshot ? [getHeroPrimaryFocusId()] : [];
    const queueFocusIds = renderedQueuedDownloads.map((item) =>
      getDownloadMainFocusId(item.id)
    );
    const pausedFocusIds = renderedPausedDownloads.map((item) =>
      getDownloadMainFocusId(item.id)
    );
    const completedFocusIds = completedDownloads.map((item) =>
      getDownloadMainFocusId(item.id)
    );

    return buildDownloadsMainNavigationOverrides([
      heroFocusIds,
      queueFocusIds,
      pausedFocusIds,
      completedFocusIds,
    ]);
  }, [
    completedDownloads,
    displayedHeroSnapshot,
    renderedPausedDownloads,
    renderedQueuedDownloads,
  ]);
  const firstVisibleListFocusId =
    renderedQueuedDownloads[0]?.id != null
      ? getDownloadMainFocusId(renderedQueuedDownloads[0].id)
      : renderedPausedDownloads[0]?.id != null
        ? getDownloadMainFocusId(renderedPausedDownloads[0].id)
        : completedDownloads[0]?.id != null
          ? getDownloadMainFocusId(completedDownloads[0].id)
          : undefined;
  const moveModePreviewPlacement = useMemo(
    () =>
      moveMode ? getPreviewPlacement(moveMode, moveMode.sourceGameId) : null,
    [moveMode]
  );
  const moveModePreviewPlacementKey = useMemo(
    () =>
      moveMode ? getPreviewPlacementKey(moveMode, moveMode.sourceGameId) : null,
    [moveMode]
  );
  const moveModeTargetFocusId = useMemo(() => {
    if (!moveMode) return null;

    const previewPlacement = moveModePreviewPlacement;

    if (!previewPlacement) return null;

    return previewPlacement.kind === "hero"
      ? getHeroPrimaryFocusId()
      : getDownloadMainFocusId(moveMode.sourceGameId);
  }, [moveModePreviewPlacement, moveMode?.sourceGameId]);
  const isCrossSectionMoveModePreview = useMemo(() => {
    const previousKind = previousMoveModePlacementKindRef.current;
    const currentKind = moveModePreviewPlacement?.kind ?? null;

    if (!previousKind || !currentKind || previousKind === currentKind) {
      return false;
    }

    return (
      (previousKind === "queue" && currentKind === "paused") ||
      (previousKind === "paused" && currentKind === "queue")
    );
  }, [moveModePreviewPlacement?.kind]);
  const dragPreviewPlacementKey = useMemo(
    () =>
      dragPreviewState && dragSource
        ? getPreviewPlacementKey(dragPreviewState, dragSource.gameId)
        : null,
    [dragPreviewState, dragSource]
  );

  const visibleMainFocusIds = useMemo(() => {
    const ids: string[] = [];

    if (displayedHeroSnapshot) {
      ids.push(getHeroPrimaryFocusId());
    }

    renderedQueuedDownloads.forEach((item) => {
      ids.push(getDownloadMainFocusId(item.id));
    });

    renderedPausedDownloads.forEach((item) => {
      ids.push(getDownloadMainFocusId(item.id));
    });

    completedDownloads.forEach((item) => {
      ids.push(getDownloadMainFocusId(item.id));
    });

    return ids;
  }, [
    completedDownloads,
    displayedHeroSnapshot,
    renderedPausedDownloads,
    renderedQueuedDownloads,
  ]);

  const getRemovalFallbackFocusId = useCallback(
    (sourceSection: DownloadSection, removedGameId: string) => {
      const queueIds = renderedQueuedDownloads.map((item) => item.id);
      const pausedIds = renderedPausedDownloads.map((item) => item.id);
      const completedIds = completedDownloads.map((item) => item.id);

      const sameSectionFocusId =
        sourceSection === "queue"
          ? getNextFocusIdInSection(queueIds, removedGameId)
          : sourceSection === "paused"
            ? getNextFocusIdInSection(pausedIds, removedGameId)
            : sourceSection === "completed"
              ? getNextFocusIdInSection(completedIds, removedGameId)
              : null;

      if (sameSectionFocusId) {
        return sameSectionFocusId;
      }

      const getFirstFocusId = (gameIds: string[]) =>
        gameIds[0] ? getDownloadMainFocusId(gameIds[0]) : null;

      if (sourceSection === "hero") {
        return (
          getFirstFocusId(queueIds) ??
          getFirstFocusId(pausedIds) ??
          getFirstFocusId(completedIds) ??
          null
        );
      }

      if (sourceSection === "queue") {
        return (
          getFirstFocusId(pausedIds) ??
          getFirstFocusId(completedIds) ??
          (displayedHeroSnapshot ? getHeroPrimaryFocusId() : null)
        );
      }

      if (sourceSection === "paused") {
        return (
          getFirstFocusId(queueIds) ??
          getFirstFocusId(completedIds) ??
          (displayedHeroSnapshot ? getHeroPrimaryFocusId() : null)
        );
      }

      return (
        getFirstFocusId(pausedIds) ??
        getFirstFocusId(queueIds) ??
        (displayedHeroSnapshot ? getHeroPrimaryFocusId() : null)
      );
    },
    [
      completedDownloads,
      displayedHeroSnapshot,
      renderedPausedDownloads,
      renderedQueuedDownloads,
    ]
  );

  const [removalConfirmRequest, setRemovalConfirmRequest] = useState<
    | {
        mode: "cancel";
        game: LibraryGame;
        section: Exclude<DownloadSection, "completed">;
      }
    | { mode: "completed"; game: LibraryGame }
    | null
  >(null);

  const executeRemovalCancel = useCallback(
    async (
      game: LibraryGame,
      section: Exclude<DownloadSection, "completed">
    ) => {
      const nextFocusId = getRemovalFallbackFocusId(section, game.id);

      await cancelDownload(game);

      if (nextFocusId) {
        setPendingFocusId(nextFocusId);
      }
    },
    [cancelDownload, getRemovalFallbackFocusId]
  );

  const executeCompletedRemoval = useCallback(
    async (game: LibraryGame) => {
      const nextFocusId = getRemovalFallbackFocusId("completed", game.id);

      await removeDownload(game);

      if (nextFocusId) {
        setPendingFocusId(nextFocusId);
      }
    },
    [getRemovalFallbackFocusId, removeDownload]
  );

  const handleRemovalCancel = useCallback(
    (game: LibraryGame, section: Exclude<DownloadSection, "completed">) => {
      setRemovalConfirmRequest({ mode: "cancel", game, section });
    },
    []
  );

  const handleCompletedRemoval = useCallback((game: LibraryGame) => {
    setRemovalConfirmRequest({ mode: "completed", game });
  }, []);

  const confirmRemovalRequest = useCallback(() => {
    const req = removalConfirmRequest;
    setRemovalConfirmRequest(null);
    if (!req) return;
    if (req.mode === "cancel") {
      void executeRemovalCancel(req.game, req.section);
    } else {
      void executeCompletedRemoval(req.game);
    }
  }, [executeCompletedRemoval, executeRemovalCancel, removalConfirmRequest]);

  useEffect(() => {
    if (!pendingFocusId) return;
    if (!visibleMainFocusIds.includes(pendingFocusId)) return;

    const frameId = globalThis.window.requestAnimationFrame(() => {
      setFocus(pendingFocusId);

      if (!isHeroOptimisticCommitPending) {
        setPendingFocusId(null);
      }
    });

    return () => {
      globalThis.window.cancelAnimationFrame(frameId);
    };
  }, [
    isHeroOptimisticCommitPending,
    pendingFocusId,
    setFocus,
    visibleMainFocusIds,
  ]);

  useEffect(() => {
    if (currentFocusRegionId !== BIG_PICTURE_HEADER_REGION_ID) return;

    const pageElement = pageRef.current;
    if (!pageElement || pageElement.scrollTop <= 0) return;

    pageElement.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }, [currentFocusRegionId]);

  useEffect(() => {
    if (!moveModePreviewPlacementKey) return;
    if (!moveModeTargetFocusId) return;
    if (!visibleMainFocusIds.includes(moveModeTargetFocusId)) return;

    const frameId = globalThis.window.requestAnimationFrame(() => {
      setFocus(moveModeTargetFocusId);
    });

    return () => {
      globalThis.window.cancelAnimationFrame(frameId);
    };
  }, [
    moveModePreviewPlacementKey,
    moveModeTargetFocusId,
    setFocus,
    visibleMainFocusIds,
  ]);

  useEffect(() => {
    if (
      !moveMode ||
      !moveModePreviewPlacementKey ||
      !isCrossSectionMoveModePreview
    ) {
      return;
    }

    const root = pageRef.current;
    if (!root) return;

    const frameId = globalThis.window.requestAnimationFrame(() => {
      const target = resolvePreviewTargetElement(
        root,
        moveMode,
        moveMode.sourceGameId
      );
      if (!target) return;

      scrollPreviewTargetIntoView(root, target, "prefer-center", {
        centerThreshold: MOVE_MODE_CROSS_SECTION_CENTER_THRESHOLD,
      });
    });

    return () => {
      globalThis.window.cancelAnimationFrame(frameId);
    };
  }, [isCrossSectionMoveModePreview, moveMode, moveModePreviewPlacementKey]);

  useEffect(() => {
    previousMoveModePlacementKindRef.current =
      moveModePreviewPlacement?.kind ?? null;
  }, [moveModePreviewPlacement?.kind]);

  useEffect(() => {
    dragSourceRef.current = dragSource;
  }, [dragSource]);

  useEffect(() => stopDragEdgeAutoScroll, [stopDragEdgeAutoScroll]);

  useEffect(() => {
    if (!dragSource) return;

    const handlePointerMove = (event: PointerEvent) => {
      updateDragEdgeAutoScroll({
        x: event.clientX,
        y: event.clientY,
      });
    };

    globalThis.window.addEventListener("pointermove", handlePointerMove);

    return () => {
      globalThis.window.removeEventListener("pointermove", handlePointerMove);
      stopDragEdgeAutoScroll();
    };
  }, [dragSource, stopDragEdgeAutoScroll, updateDragEdgeAutoScroll]);

  useEffect(() => {
    if (!optimisticCommitState) return;

    const actualLayout = getBasePreviewLayoutState(
      optimisticCommitState.sourceGameId
    );

    if (optimisticCommitState.targetPlacement.kind === "hero") {
      if (
        displayedHeroSnapshot?.id === optimisticCommitState.sourceGameId &&
        displayedHeroSnapshot.mode === "normal" &&
        !isHeroSnapshotTransitioning
      ) {
        setOptimisticCommitState(null);
        if (pendingFocusId === getHeroPrimaryFocusId()) {
          setPendingFocusId(null);
        }
      }

      return;
    }

    if (arePreviewLayoutsEqual(actualLayout, optimisticCommitState.layout)) {
      setOptimisticCommitState(null);
    }
  }, [
    displayedHeroSnapshot,
    getBasePreviewLayoutState,
    isHeroSnapshotTransitioning,
    optimisticCommitState,
    pendingFocusId,
  ]);

  useEffect(() => {
    if (!dragPreviewState || !dragSource || !dragPreviewPlacementKey) return;

    const root = pageRef.current;
    if (!root) return;

    const frameId = globalThis.window.requestAnimationFrame(() => {
      const target = resolvePreviewTargetElement(
        root,
        dragPreviewState,
        dragSource.gameId
      );
      if (!target) return;

      scrollPreviewTargetIntoView(
        root,
        target,
        dragTarget?.kind === "hero" ? "prefer-center" : "keep-visible"
      );
    });

    return () => {
      globalThis.window.cancelAnimationFrame(frameId);
    };
  }, [dragPreviewPlacementKey, dragPreviewState, dragSource, dragTarget?.kind]);

  const beginMoveMode = useCallback(
    (gameId: string) => {
      if (moveMode) return;

      const placement = getOriginalPlacement(gameId);
      if (!placement) return;

      if (placement === "hero" && !activeDownload?.canMoveFromHero) {
        return;
      }

      setMoveMode({
        sourceGameId: gameId,
        sourcePlacement: placement,
        moveTarget:
          placement === "hero"
            ? getTargetForPlacement("hero", 0)
            : getTargetForPlacement(
                placement,
                placement === "queue"
                  ? queuedDownloads.findIndex((item) => item.id === gameId)
                  : pausedDownloads.findIndex((item) => item.id === gameId)
              ),
        originalHeroId: activeDownload?.id ?? null,
        originalQueueIds: queuedDownloads.map((item) => item.id),
        originalPausedIds: pausedDownloads.map((item) => item.id),
        heroId: activeDownload?.id ?? null,
        queueIds: queuedDownloads.map((item) => item.id),
        pausedIds: pausedDownloads.map((item) => item.id),
        isCommitting: false,
      });
    },
    [
      activeDownload,
      getOriginalPlacement,
      moveMode,
      pausedDownloads,
      queuedDownloads,
    ]
  );

  const cancelMoveMode = useCallback(() => {
    if (!moveMode) return;

    setPendingFocusId(
      getRepresentativeFocusIdForPlacement(
        moveMode.sourcePlacement,
        moveMode.sourceGameId
      )
    );
    setMoveMode(null);
  }, [moveMode]);

  const stepMoveMode = useCallback(
    (direction: "up" | "down") => {
      setMoveMode((current) => {
        if (!current || current.isCommitting) return current;
        const nextTarget = getNextMoveTarget(
          current,
          direction,
          canPromoteToHero
        );
        if (!nextTarget) return current;

        return applyPreviewPlacementToMoveModeState(
          current,
          nextTarget,
          canPromoteToHero
        );
      });
    },
    [canPromoteToHero]
  );

  const confirmMoveMode = useCallback(async () => {
    if (!moveMode || moveMode.isCommitting) return;

    const finalPlacement = getPreviewPlacement(moveMode, moveMode.sourceGameId);
    if (!finalPlacement) return;

    const isSamePlacement =
      moveMode.heroId === moveMode.originalHeroId &&
      areIdListsEqual(moveMode.queueIds, moveMode.originalQueueIds) &&
      areIdListsEqual(moveMode.pausedIds, moveMode.originalPausedIds);

    if (isSamePlacement) {
      setPendingFocusId(
        getRepresentativeFocusIdForPlacement(
          moveMode.sourcePlacement,
          moveMode.sourceGameId
        )
      );
      setMoveMode(null);
      return;
    }

    setMoveMode((current) =>
      current ? { ...current, isCommitting: true } : current
    );

    const optimisticCommit = beginOptimisticCommit(
      moveMode.sourceGameId,
      moveMode.sourcePlacement,
      finalPlacement
    );

    try {
      await commitPreviewPlacement(
        moveMode.sourceGameId,
        moveMode.sourcePlacement,
        finalPlacement
      );
    } catch (error) {
      setOptimisticCommitState(null);
      setPendingFocusId(
        getRepresentativeFocusIdForPlacement(
          moveMode.sourcePlacement,
          moveMode.sourceGameId
        )
      );
      throw error;
    } finally {
      if (!optimisticCommit) {
        setPendingFocusId(
          getRepresentativeFocusIdForMoveTarget(
            moveMode.sourceGameId,
            finalPlacement
          )
        );
      }
      setMoveMode(null);
    }
  }, [beginOptimisticCommit, commitPreviewPlacement, moveMode]);

  useNavigationScreenActions(
    moveMode
      ? {
          press: {
            a: () => {
              void confirmMoveMode();
            },
            b: () => {
              cancelMoveMode();
            },
          },
          direction: {
            up: () => stepMoveMode("up"),
            down: () => stepMoveMode("down"),
            left: () => {},
            right: () => {},
          },
        }
      : {}
  );

  const handleOpen = (href: string) => {
    if (moveMode) return;

    if (suppressOpenRef.current) {
      suppressOpenRef.current = false;
      return;
    }

    navigate(href);
  };

  const closeDownloadMenu = useCallback(() => {
    setMenuState((current) => ({
      ...current,
      visible: false,
      item: null,
      section: null,
    }));
  }, []);

  const openDownloadMenu = useCallback(
    (
      item: BigPictureDownloadListItem,
      section: "queue" | "paused" | "completed",
      position: { x: number; y: number },
      restoreFocusId: string
    ) => {
      setMenuState({
        item,
        section,
        position,
        restoreFocusId,
        visible: true,
      });
    },
    []
  );

  const heroPauseTargetDownload =
    displayedHeroSnapshot?.mode === "normal" &&
    activeDownload?.id === displayedHeroSnapshot.id
      ? activeDownload
      : null;

  const handleHeroCancel = useCallback(async () => {
    if (!heroPauseTargetDownload) return;

    const nextFocusId = getRemovalFallbackFocusId(
      "hero",
      heroPauseTargetDownload.id
    );

    await cancelDownload(heroPauseTargetDownload.game);

    if (nextFocusId) {
      setPendingFocusId(nextFocusId);
    }
  }, [cancelDownload, getRemovalFallbackFocusId, heroPauseTargetDownload]);

  const downloadMenuItems = useMemo<ContextMenuItem[]>(() => {
    if (!menuState.item || !menuState.section) return [];

    const item = menuState.item;

    if (menuState.section === "queue") {
      return [
        {
          id: "move-to-paused",
          label: "Pause",
          disabled: interactionsLocked,
          onSelect: () => moveToPaused(item.game),
        },
        {
          id: "cancel",
          label: "Cancel",
          danger: true,
          disabled: interactionsLocked,
          restoreFocusOnClose: false,
          onSelect: () => handleRemovalCancel(item.game, "queue"),
        },
      ];
    }

    if (menuState.section === "paused") {
      return [
        ...((item.game.download?.downloader === Downloader.Epic ||
          item.game.download?.downloader === Downloader.Steam ||
          item.game.download?.downloader === Downloader.Gog) &&
        item.game.download.status === "error"
          ? [
              {
                id: "epic-integrations",
                label: t("integrations", { ns: "settings" }),
                disabled: interactionsLocked,
                onSelect: () => navigate("/settings?tab=integrations"),
              },
            ]
          : []),
        {
          id: "cancel",
          label: "Cancel",
          danger: true,
          disabled: interactionsLocked,
          restoreFocusOnClose: false,
          onSelect: () => handleRemovalCancel(item.game, "paused"),
        },
      ];
    }

    const completedStep = getFinishedDownloadStep(
      item.game,
      installerAvailability[item.game.id] === true
    );
    const hasInstaller = installerAvailability[item.game.id] === true;
    const isEpic =
      item.game.download?.downloader === Downloader.Epic ||
      item.game.download?.downloader === Downloader.Steam ||
      item.game.download?.downloader === Downloader.Gog;

    return [
      ...(hasInstaller &&
      completedStep !== "install" &&
      completedStep !== "installing" &&
      completedStep !== "extracting"
        ? [
            {
              id: "run-installer",
              label: t("run_installer"),
              disabled: interactionsLocked,
              onSelect: () => runInstaller(item.game),
            } satisfies ContextMenuItem,
          ]
        : []),
      ...(completedStep === "install"
        ? [
            {
              id: "select-executable",
              label: t("select_executable"),
              disabled: interactionsLocked,
              onSelect: () =>
                setExecutablePickerTarget({
                  shop: item.game.shop,
                  objectId: item.game.objectId,
                }),
            } satisfies ContextMenuItem,
          ]
        : []),
      ...(isEpic
        ? []
        : [
            ...(completedStep !== "extracting"
              ? [
                  {
                    id: "extract-files",
                    label: t("extract_files", {
                      defaultValue: "Extrair Arquivos",
                    }),
                    disabled: interactionsLocked,
                    onSelect: () => {
                      void window.electron.extractGameDownload(
                        item.game.shop,
                        item.game.objectId
                      );
                    },
                  } satisfies ContextMenuItem,
                ]
              : []),
            {
              id: "open-folder",
              label: t("open_folder", { ns: "game_details" }),
              disabled: interactionsLocked,
              onSelect: () =>
                globalThis.window.electron.openGameInstallerPath(
                  item.game.shop,
                  item.game.objectId
                ),
            } satisfies ContextMenuItem,
          ]),
      ...(item.seedAction
        ? [
            {
              id: "toggle-seeding",
              label:
                item.seedAction === "pause" ? "Stop Seeding" : "Resume Seeding",
              disabled: interactionsLocked,
              onSelect: () => {
                if (item.seedAction === "pause") {
                  return pauseSeeding(item.game);
                }

                return resumeSeeding(item.game);
              },
            } satisfies ContextMenuItem,
          ]
        : []),
      ...(item.canRemove
        ? [
            {
              id: "remove",
              label: "Remove",
              danger: true,
              disabled: interactionsLocked,
              restoreFocusOnClose: false,
              onSelect: () => handleCompletedRemoval(item.game),
            } satisfies ContextMenuItem,
          ]
        : []),
    ];
  }, [
    canPromoteToHero,
    handleCompletedRemoval,
    handleRemovalCancel,
    installerAvailability,
    interactionsLocked,
    menuState.item,
    menuState.section,
    moveQueuedDownload,
    moveToPaused,
    pauseSeeding,
    resumeSeeding,
    runInstaller,
    sendToQueue,
    startNow,
    navigate,
    t,
  ]);

  useEffect(() => {
    if (moveMode) return;

    const root = pageRef.current;

    if (!root) return;

    const cleanupFns: Array<() => void> = [];

    const sourceElements = Array.from(
      root.querySelectorAll<HTMLElement>("[data-download-drag-source='true']")
    );

    for (const element of sourceElements) {
      const gameId = element.dataset.gameId;
      const placement = element.dataset.dragPlacement;

      if (!gameId) continue;
      if (
        placement !== "hero" &&
        placement !== "queue" &&
        placement !== "paused"
      ) {
        continue;
      }

      cleanupFns.push(
        draggable({
          element,
          canDrag: () => {
            if (placement === "hero") {
              return Boolean(activeDownload?.canMoveFromHero);
            }

            return true;
          },
          getInitialData: () => ({
            gameId,
            placement,
          }),
        })
      );
    }

    const listContainerElements = Array.from(
      root.querySelectorAll<HTMLElement>(
        "[data-download-drop-role='container']"
      )
    );

    for (const element of listContainerElements) {
      cleanupFns.push(
        dropTargetForElements({
          element,
          getIsSticky: () => true,
          canDrop: ({ source }) => {
            if (!isDragSourceData(source.data)) return false;
            if (source.data.placement === "hero") {
              return Boolean(activeDownload?.canMoveFromHero);
            }
            return true;
          },
          getData: ({ element: dropElement }) => {
            const targetElement = dropElement as HTMLElement;
            const placement = targetElement.dataset.dropPlacement;
            const rawIndex = targetElement.dataset.dropIndex;
            const index = Number(rawIndex ?? "0");

            if (
              (placement !== "queue" && placement !== "paused") ||
              Number.isNaN(index)
            ) {
              return {};
            }

            return {
              kind: placement,
              index,
            };
          },
        })
      );
    }

    const cardTargetElements = Array.from(
      root.querySelectorAll<HTMLElement>("[data-download-drop-role='card']")
    );

    for (const element of cardTargetElements) {
      cleanupFns.push(
        dropTargetForElements({
          element,
          getIsSticky: () => true,
          canDrop: ({ source }) => {
            if (!isDragSourceData(source.data)) return false;
            if (source.data.placement === "hero") {
              return Boolean(activeDownload?.canMoveFromHero);
            }
            return true;
          },
          getData: ({ element: dropElement, input }) => {
            const targetElement = dropElement as HTMLElement;
            const placement = targetElement.dataset.dropPlacement;
            const rawIndex = targetElement.dataset.dropIndex;
            const index = Number(rawIndex ?? "0");

            if (
              (placement !== "queue" && placement !== "paused") ||
              Number.isNaN(index)
            ) {
              return {};
            }

            const bounds = targetElement.getBoundingClientRect();
            const midpoint = bounds.top + bounds.height / 2;
            const insertionIndex = index + (input.clientY >= midpoint ? 1 : 0);

            return {
              kind: placement,
              index: insertionIndex,
            };
          },
        })
      );
    }

    const heroTargetElement = root.querySelector<HTMLElement>(
      "[data-download-drop-target='hero']"
    );

    if (heroTargetElement) {
      cleanupFns.push(
        dropTargetForElements({
          element: heroTargetElement,
          getIsSticky: () => true,
          canDrop: ({ source }) => {
            if (!isDragSourceData(source.data)) return false;
            if (source.data.placement === "hero") return false;

            return canPromoteToHero;
          },
          getData: () => ({
            kind: "hero",
          }),
        })
      );
    }

    cleanupFns.push(
      monitorForElements({
        canMonitor: ({ source }) => isDragSourceData(source.data),
        onDragStart: ({ source }) => {
          if (!isDragSourceData(source.data)) return;
          setDragSource(source.data);
          lastDragAssistTargetRef.current = null;
          updateMouseDragPreview(source.data, null);
        },
        onDrag: ({ source, location }) => {
          if (!isDragSourceData(source.data)) return;

          const currentTarget = location.current.dropTargets[0]?.data
            ? getDragTargetFromData(location.current.dropTargets[0].data)
            : null;

          maybeRunHeroDragAssist(currentTarget);
          updateMouseDragPreview(source.data, currentTarget);
        },
        onDropTargetChange: ({ source, location }) => {
          if (!isDragSourceData(source.data)) return;

          const currentTarget = location.current.dropTargets[0]?.data
            ? getDragTargetFromData(location.current.dropTargets[0].data)
            : null;

          maybeRunHeroDragAssist(currentTarget);
          updateMouseDragPreview(source.data, currentTarget);
        },
        onDrop: ({ source, location }) => {
          stopDragEdgeAutoScroll();
          setDragSource(null);
          setDragTarget(null);
          setDragPreviewState(null);

          if (!isDragSourceData(source.data)) return;
          const dragSourceData = source.data;

          const resolvedTarget = location.current.dropTargets[0]?.data
            ? getDragTargetFromData(location.current.dropTargets[0].data)
            : null;

          if (!resolvedTarget) return;

          suppressOpenRef.current = true;
          const optimisticCommit = beginOptimisticCommit(
            dragSourceData.gameId,
            dragSourceData.placement,
            resolvedTarget.kind === "hero"
              ? resolvedTarget
              : {
                  kind: resolvedTarget.kind,
                  index: resolvedTarget.index,
                }
          );

          void commitDragTarget(
            dragSourceData.gameId,
            dragSourceData.placement,
            resolvedTarget
          )
            .catch(() => {
              setOptimisticCommitState(null);
              setPendingFocusId(
                getRepresentativeFocusIdForPlacement(
                  dragSourceData.placement,
                  dragSourceData.gameId
                )
              );
            })
            .finally(() => {
              if (!optimisticCommit) {
                setPendingFocusId(
                  getRepresentativeFocusIdForMoveTarget(
                    dragSourceData.gameId,
                    resolvedTarget
                  )
                );
              }
              globalThis.window.setTimeout(() => {
                suppressOpenRef.current = false;
              }, 0);
            });
        },
      })
    );

    return combine(...cleanupFns);
  }, [
    activeDownload?.canMoveFromHero,
    canPromoteToHero,
    beginOptimisticCommit,
    commitDragTarget,
    maybeRunHeroDragAssist,
    moveMode,
    stopDragEdgeAutoScroll,
    updateMouseDragPreview,
  ]);

  const getDownloadCardFocusActions = useCallback(
    (
      itemId: string,
      canEnterMoveMode: boolean,
      listItem: BigPictureDownloadListItem,
      section: "queue" | "paused" | "completed",
      optionsDisabled: boolean,
      completedAction?: () => void
    ): FocusItemActions => {
      const pressX = canEnterMoveMode
        ? () => {
            beginMoveMode(itemId);
          }
        : completedAction;

      return {
        primary: moveMode ? "off" : "auto",
        press: {
          x: moveMode ? undefined : pressX,
          y:
            optionsDisabled || moveMode
              ? undefined
              : () => {
                  const optionsFocusId =
                    getDownloadOptionsActionFocusId(itemId);
                  const element =
                    globalThis.document.getElementById(optionsFocusId);
                  if (!(element instanceof HTMLElement)) return;

                  openDownloadMenu(
                    listItem,
                    section,
                    getDownloadMenuPosition(element),
                    optionsFocusId
                  );
                },
        },
      };
    },
    [beginMoveMode, moveMode, openDownloadMenu]
  );

  const grabbedGameId = moveMode?.sourceGameId ?? null;

  const torrentDropOverlay = isTorrentFileDragOver ? (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(9, 12, 18, 0.82)",
        backdropFilter: "blur(8px)",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          padding: "32px 48px",
          borderRadius: 18,
          border: "2px dashed var(--bp-highlight, #30edc5)",
          background: "rgba(48, 237, 197, 0.1)",
          color: "#ffffff",
          fontSize: 20,
          fontWeight: 700,
          textAlign: "center",
        }}
      >
        Solte o arquivo .torrent aqui para iniciar o download
      </div>
    </div>
  ) : null;

  if (!hasDownloads) {
    return (
      <div
        className="downloads-page downloads-page--empty"
        onDragOver={handleTorrentFileDragOver}
        onDragLeave={handleTorrentFileDragLeave}
        onDrop={handleTorrentFileDrop}
      >
        {torrentDropOverlay}
        <div className="downloads-page__empty-state">
          <Typography variant="h2">No downloads yet</Typography>
          <Typography className="downloads-page__empty-copy">
            Start a download or drag &amp; drop a .torrent file here.
          </Typography>
        </div>
      </div>
    );
  }

  return (
    <VerticalFocusGroup regionId={DOWNLOADS_PAGE_REGION_ID} asChild>
      <div
        ref={pageRef}
        className="downloads-page"
        onDragOver={handleTorrentFileDragOver}
        onDragLeave={handleTorrentFileDragLeave}
        onDrop={handleTorrentFileDrop}
        data-suppress-navigation-autoscroll={
          isCrossSectionMoveModePreview ? "true" : undefined
        }
      >
        {torrentDropOverlay}
        <>
          <DownloadsHero
            snapshot={displayedHeroSnapshot}
            backgroundLayers={heroBackgroundLayers}
            getLayerEventHandlers={getHeroLayerEventHandlers}
            navigationOrder={DOWNLOADS_REGION_NAVIGATION_ORDER.hero}
            isInteractive={!heroInteractionDisabled}
            onPauseOrResume={() => {
              if (!heroPauseTargetDownload) return;
              if (heroPauseTargetDownload.pauseOrResumeAction === "resume") {
                void resumeDownload(heroPauseTargetDownload.game);
                return;
              }

              void pauseDownload(heroPauseTargetDownload.game);
            }}
            onCancel={() => {
              void handleHeroCancel();
            }}
            onOpenDetails={() => {
              if (!displayedHeroSnapshot) return;
              handleOpen(displayedHeroSnapshot.href);
            }}
            isMoveGrabbed={
              Boolean(displayedHeroSnapshot) &&
              grabbedGameId === displayedHeroSnapshot?.id
            }
            isDragSource={
              Boolean(displayedHeroSnapshot) && !heroInteractionDisabled
            }
            isDragging={dragSource?.gameId === displayedHeroSnapshot?.id}
            isDropActive={areTargetsEqual(dragTarget, { kind: "hero" })}
            isDropDisabled={Boolean(displayedHeroSnapshot && !canPromoteToHero)}
            isMoveModeActive={Boolean(moveMode)}
            nextListFocusId={firstVisibleListFocusId}
          />

          <div className="downloads-page__hero-stats-stack">
            <DownloadsProgressStats
              title={heroPanelState?.progressPanel.title ?? "Waiting Download"}
              progress={heroPanelState?.progressPanel.progress ?? 0}
              progressLabel={
                heroPanelState?.progressPanel.progressLabel ?? "0%"
              }
              transferLabel={
                heroPanelState?.progressPanel.transferLabel ?? "-- / --"
              }
              etaLabel={heroPanelState?.progressPanel.etaLabel ?? "--"}
              accentColor={displayedHeroSnapshot?.accentColor ?? undefined}
            />

            <DownloadsNetworkStats
              speedLabel={heroPanelState?.networkPanel.speedLabel ?? "0 B/s"}
              peakSpeedLabel={
                heroPanelState?.networkPanel.peakSpeedLabel ?? "0 B/s"
              }
              speedHistory={
                heroPanelState?.networkPanel.speedHistory ??
                neutralNetworkStats.speedHistory
              }
              speedHistoryLabels={
                heroPanelState?.networkPanel.speedHistoryLabels ??
                neutralNetworkStats.speedHistoryLabels
              }
              downloaderLabel={
                heroPanelState?.networkPanel.downloaderLabel ?? null
              }
              seeds={heroPanelState?.networkPanel.seeds ?? null}
              peers={heroPanelState?.networkPanel.peers ?? null}
              showSeedsAndPeers={
                heroPanelState?.networkPanel.showSeedsAndPeers ?? false
              }
              accentColor={displayedHeroSnapshot?.accentColor ?? undefined}
            />
          </div>
        </>

        {renderedQueuedDownloads.length > 0 || dragSource || grabbedGameId ? (
          <Section title="Queued" count={renderedQueuedDownloads.length}>
            <VerticalFocusGroup
              className="downloads-page__list"
              navigationOrder={DOWNLOADS_REGION_NAVIGATION_ORDER.queue}
              data-download-drop-role="container"
              data-download-drop-target="queue"
              data-drop-placement="queue"
              data-drop-index={renderedQueuedDownloads.length}
            >
              {renderedQueuedDownloads.length === 0 ? (
                <div
                  className={cx(
                    "downloads-page__drop-target-shell downloads-page__queue-empty-shell",
                    areTargetsEqual(dragTarget, { kind: "queue", index: 0 }) &&
                      "downloads-page__drop-target--active"
                  )}
                >
                  <Typography className="downloads-page__empty-copy">
                    Drag downloads here to line them up for automatic start.
                  </Typography>
                </div>
              ) : null}

              {renderedQueuedDownloads.map((item, index) => (
                <DownloadsGameCard
                  key={item.id}
                  gameId={item.id}
                  variant="queue"
                  title={item.title}
                  coverImageUrl={item.coverImageUrl}
                  logoImageUrl={getDownloadLogoImageUrl(item.game)}
                  metaLabel={item.metaLabel}
                  secondaryLabel={item.secondaryLabel}
                  progress={item.progress}
                  progressLabel={item.progressLabel}
                  onOpen={() => handleOpen(item.href)}
                  onPrimaryAction={() => moveToPaused(item.game)}
                  primaryActionLabel="Pause"
                  primaryActionDisabled={interactionsLocked}
                  onOpenOptions={(event) => {
                    openDownloadMenu(
                      item,
                      "queue",
                      getDownloadMenuPosition(event.currentTarget),
                      getDownloadOptionsActionFocusId(item.id)
                    );
                  }}
                  optionsDisabled={interactionsLocked}
                  dragPlacement={!moveMode ? "queue" : undefined}
                  dropPlacement="queue"
                  dropIndex={index}
                  navigationOrder={index}
                  isDragging={dragSource?.gameId === item.id}
                  focusId={getDownloadMainFocusId(item.id)}
                  navigationOverrides={
                    mainNavigationOverridesByFocusId[
                      getDownloadMainFocusId(item.id)
                    ]
                  }
                  focusActions={getDownloadCardFocusActions(
                    item.id,
                    true,
                    item,
                    "queue",
                    interactionsLocked
                  )}
                  isMoveGrabbed={grabbedGameId === item.id}
                  primaryActionFocusId={getDownloadPrimaryActionFocusId(item.id)}
                  optionsFocusId={getDownloadOptionsActionFocusId(item.id)}
                />
              ))}
            </VerticalFocusGroup>
          </Section>
        ) : null}

        {renderedPausedDownloads.length > 0 || dragSource || grabbedGameId ? (
          <Section title="Paused" count={renderedPausedDownloads.length}>
            <VerticalFocusGroup
              className="downloads-page__list"
              navigationOrder={DOWNLOADS_REGION_NAVIGATION_ORDER.paused}
              data-download-drop-role="container"
              data-download-drop-target="paused"
              data-drop-placement="paused"
              data-drop-index={renderedPausedDownloads.length}
            >
              {renderedPausedDownloads.length === 0 ? (
                <div
                  className={cx(
                    "downloads-page__drop-target-shell",
                    "downloads-page__paused-drop-shell",
                    areTargetsEqual(dragTarget, { kind: "paused", index: 0 }) &&
                      "downloads-page__drop-target--active"
                  )}
                >
                  <Typography className="downloads-page__empty-copy">
                    Downloads you pause manually will stay here until you move
                    them.
                  </Typography>
                </div>
              ) : null}

            {renderedPausedDownloads.map((item, index) => (
              <DownloadsGameCard
                key={item.id}
                gameId={item.id}
                variant="paused"
                title={item.title}
                coverImageUrl={item.coverImageUrl}
                logoImageUrl={getDownloadLogoImageUrl(item.game)}
                metaLabel={item.metaLabel}
                secondaryLabel={item.secondaryLabel}
                progress={item.progress}
                progressLabel={item.progressLabel}
                onOpen={() => handleOpen(item.href)}
                onPrimaryAction={() => sendToQueue(item.game)}
                primaryActionLabel="Resume"
                primaryActionDisabled={interactionsLocked}
                onOpenOptions={(event) => {
                  openDownloadMenu(
                    item,
                    "paused",
                    getDownloadMenuPosition(event.currentTarget),
                    getDownloadOptionsActionFocusId(item.id)
                  );
                }}
                optionsDisabled={interactionsLocked}
                dragPlacement={!moveMode ? "paused" : undefined}
                dropPlacement="paused"
                dropIndex={index}
                navigationOrder={index}
                isDragging={dragSource?.gameId === item.id}
                focusId={getDownloadMainFocusId(item.id)}
                navigationOverrides={
                  mainNavigationOverridesByFocusId[
                    getDownloadMainFocusId(item.id)
                  ]
                }
                focusActions={getDownloadCardFocusActions(
                  item.id,
                  true,
                  item,
                  "paused",
                  interactionsLocked
                )}
                isMoveGrabbed={grabbedGameId === item.id}
                primaryActionFocusId={getDownloadPrimaryActionFocusId(item.id)}
                optionsFocusId={getDownloadOptionsActionFocusId(item.id)}
              />
            ))}
          </VerticalFocusGroup>
        </Section>
        ) : null}

        {completedDownloads.length > 0 ? (
          <Section
            title="Downloads Completed"
            count={completedDownloads.length}
          >
            <VerticalFocusGroup
              className="downloads-page__list"
              navigationOrder={DOWNLOADS_REGION_NAVIGATION_ORDER.completed}
            >
              {completedDownloads.map((item, index) => {
                const completedAction = getCompletedAction(item.game);

                return (
                  <DownloadsGameCard
                    key={item.id}
                    gameId={item.id}
                    variant="completed"
                    title={item.title}
                    coverImageUrl={item.coverImageUrl}
                    logoImageUrl={getDownloadLogoImageUrl(item.game)}
                    metaLabel={item.metaLabel}
                    secondaryLabel={item.secondaryLabel}
                    rightStatusLabel={item.rightStatusLabel}
                    onOpen={() => handleOpen(item.href)}
                    onPrimaryAction={completedAction?.run}
                    primaryActionLabel={completedAction?.label}
                    primaryActionIcon={completedAction?.icon}
                    primaryActionDisabled={
                      interactionsLocked || completedAction?.disabled
                    }
                    onOpenOptions={(event) => {
                      openDownloadMenu(
                        item,
                        "completed",
                        getDownloadMenuPosition(event.currentTarget),
                        getDownloadOptionsActionFocusId(item.id)
                      );
                    }}
                    optionsDisabled={interactionsLocked}
                    navigationOrder={index}
                    focusId={getDownloadMainFocusId(item.id)}
                    navigationOverrides={
                      mainNavigationOverridesByFocusId[
                        getDownloadMainFocusId(item.id)
                      ]
                    }
                    focusActions={getDownloadCardFocusActions(
                      item.id,
                      false,
                      item,
                      "completed",
                      interactionsLocked,
                      interactionsLocked || completedAction?.disabled
                        ? undefined
                        : completedAction?.run
                    )}
                    optionsFocusId={getDownloadOptionsActionFocusId(item.id)}
                  />
                );
              })}
            </VerticalFocusGroup>
          </Section>
        ) : null}

        <BigPictureWebDownloadsSection />

        <ExecutablePickerModal
          target={executablePickerTarget}
          onClose={() => setExecutablePickerTarget(null)}
        />

        {portModalGame ? (
          <SwitchPortModal
            visible
            game={portModalGame}
            onClose={() => {
              setPortModalGame(null);
              globalThis.window.dispatchEvent(new Event("library-update"));
            }}
          />
        ) : null}

        <ContextMenu
          ariaLabel="Download options"
          items={downloadMenuItems}
          position={menuState.position}
          restoreFocusId={menuState.restoreFocusId}
          visible={menuState.visible && downloadMenuItems.length > 0}
          onClose={closeDownloadMenu}
        />
        <ConfirmationModal
          visible={pauseWarningRequest !== null}
          title={t("generated_zip_pause_title")}
          description={t("generated_zip_pause_message")}
          confirmLabel={t("pause")}
          cancelLabel={t("generated_zip_keep_downloading")}
          onConfirm={confirmPause}
          onClose={() => setPauseWarningRequest(null)}
        />
        <ConfirmationModal
          visible={removalConfirmRequest !== null}
          title={
            removalConfirmRequest?.mode === "cancel"
              ? "Cancelar download?"
              : "Remover download?"
          }
          description={
            removalConfirmRequest?.mode === "cancel"
              ? `Deseja cancelar o download de "${removalConfirmRequest.game.title}"? Os arquivos parciais serão removidos.`
              : `Deseja remover "${removalConfirmRequest?.game.title ?? ""}" da lista de downloads?`
          }
          confirmLabel={
            removalConfirmRequest?.mode === "cancel" ? "Cancelar" : "Remover"
          }
          cancelLabel="Voltar"
          onConfirm={confirmRemovalRequest}
          onClose={() => setRemovalConfirmRequest(null)}
        />
      </div>
    </VerticalFocusGroup>
  );
}
