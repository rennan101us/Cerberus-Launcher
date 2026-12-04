import { motion } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getDownloadDirectoryTitle, getDownloadersForUris, resolveDownloadDirectories, findLibraryGamePresentation, getOfficialStoreMembers, isEpicMemberInCurrentScope } from "@shared";
import { IS_DESKTOP } from "../../../../constants";
import { type DownloadOptionsSortBy } from "../../../../helpers";
import { canDownloadOnSteam, isSteamImportedGame } from "@renderer/helpers";
import { useIsNonSteamExecutable } from "@renderer/hooks/use-non-steam-executable";
import { MeasurementContext } from "../../../context/measurement.context";
import type { DiskUsage, GameRepack, LibraryGame } from "@types";
import { useGameDownloadOptions, useNavigationScreenActions, useBigPictureToast, useUserPreferences } from "../../../../hooks";
import { useVirtualKeyboardStore } from "../../../../stores";
import { Modal } from "../../../common";
import { EpicInstallModal } from "../../epic-install-modal";
import { epicInstallTiming } from "@renderer/helpers/epic-install-timing";
import { useEpicManagedConnection } from "@renderer/hooks/use-epic-managed";
import { useLibrary } from "../../../../hooks/use-library.hook";
import { DOWNLOAD_GAME_STEP_FADE_DURATION_SECONDS, DOWNLOAD_GAME_STEP_HEIGHT_DURATION_SECONDS, DownloadGameStep, type DownloadDirectorySuggestion, type DownloadGameModalProps, type SteamDownloadOptionData, type StepTransitionPhase } from "../download-game-types";
import { DownloadGameSourceList } from "./index-part-3";
import { DownloadGameOptions } from "./index-part-4";

export function DownloadGameModalSession({
  visible,
  onClose,
  game,
}: Readonly<DownloadGameModalProps>) {
  const userPreferences = useUserPreferences();
  const virtualKeyboardTarget = useVirtualKeyboardStore(
    (state) => state.target
  );
  const isVirtualKeyboardOpen = virtualKeyboardTarget !== null;
  const [selectedOption, setSelectedOption] = useState<GameRepack | null>(null);
  const [pendingSelectedOption, setPendingSelectedOption] =
    useState<GameRepack | null>(null);
  const [activeStep, setActiveStep] = useState<DownloadGameStep>(
    DownloadGameStep.SourceList
  );
  const [pendingStep, setPendingStep] = useState<DownloadGameStep | null>(null);
  const [pendingStepHeight, setPendingStepHeight] = useState<number | null>(
    null
  );
  const [transitionPhase, setTransitionPhase] =
    useState<StepTransitionPhase>("idle");
  const [, setStepFrameHeight] = useState<number | "auto">(
    "auto"
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [selectedSortOption, setSelectedSortOption] =
    useState<DownloadOptionsSortBy>("newest");
  const [downloadDirectorySuggestions, setDownloadDirectorySuggestions] =
    useState<DownloadDirectorySuggestion[]>([]);
  const [selectedDownloadPath, setSelectedDownloadPath] = useState("");
  const [automaticExtractionEnabled, setAutomaticExtractionEnabled] =
    useState(true);
  const [
    deleteArchiveFilesAfterExtraction,
    setDeleteArchiveFilesAfterExtraction,
  ] = useState(true);
  const [isPreparingOptions, setIsPreparingOptions] = useState(false);
  const stepFrameRef = useRef<HTMLDivElement | null>(null);
  const activeStepRef = useRef<HTMLDivElement | null>(null);
  const pendingStepMeasureRef = useRef<HTMLDivElement | null>(null);
  const resetStepFrameHeightTimeoutRef = useRef<number | null>(null);
  const downloadPathTouchedRef = useRef(false);
  const automaticExtractionTouchedRef = useRef(false);
  const deleteArchiveTouchedRef = useRef(false);
  const {
    downloadOptions,
    localDownloadSources,
    isCheckingSources,
    isLoading,
    emptyStateReason,
  } = useGameDownloadOptions(game, visible);
  const { downloadLibrary, updateLibrary } = useLibrary();
  const navigate = useNavigate();
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const [gogConnected, setGogConnected] = useState(false);
  const [epicConnected, setEpicConnected] = useState(false);

  useEffect(() => {
    if (!visible || !IS_DESKTOP) return;
    let cancelled = false;
    void globalThis.window.electron
      .storesGetAccounts()
      .then((res) => {
        if (!cancelled) {
          setGogConnected(Boolean(res?.gog?.connected));
          setEpicConnected(Boolean(res?.epic?.connected));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGogConnected(false);
          setEpicConnected(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const presentation = findLibraryGamePresentation(downloadLibrary, game);
  const { steam: libraryGame, epic: epicGame } = getOfficialStoreMembers(
    presentation?.members ?? []
  );
  const { installationAvailable: epicAvailable, connection } =
    useEpicManagedConnection();
  const [epicInstallGame, setEpicInstallGame] = useState<LibraryGame | null>(
    null
  );
  const isNonSteamExecutable = useIsNonSteamExecutable(libraryGame);

  const steamOption = useMemo<SteamDownloadOptionData | null>(() => {
    if (
      !canDownloadOnSteam(libraryGame) &&
      !(isSteamImportedGame(libraryGame) && isNonSteamExecutable)
    ) {
      return null;
    }

    return {
      title: game.title,
      onSelect: () => {
        if (libraryGame)
          void globalThis.window.electron.installGameOnSteam(
            libraryGame.objectId
          );
        onClose();
      },
    };
  }, [game.title, isNonSteamExecutable, libraryGame, onClose]);
  const epicGameMember = useMemo(() => {
    if (epicGame?.objectId) return { objectId: epicGame.objectId };
    if (game.shop === "epic" && game.objectId) {
      return { objectId: game.objectId };
    }
    const members = presentation?.members ?? [];
    const memberMatch = members.find(
      (m) =>
        m.shop === "epic" || (m as { source?: string }).source === "epic"
    );
    if (memberMatch?.objectId) return { objectId: memberMatch.objectId };

    const normalizedTitle = (game.title ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    if (!normalizedTitle) return null;
    const libMatch = downloadLibrary.find((entry) => {
      const isEpic =
        entry.shop === "epic" ||
        (entry as { source?: string }).source === "epic";
      if (!isEpic) return false;
      const entryNorm = (entry.title ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "");
      return entryNorm === normalizedTitle;
    });
    return libMatch?.objectId ? { objectId: libMatch.objectId } : null;
  }, [downloadLibrary, epicGame?.objectId, game.objectId, game.shop, game.title, presentation?.members]);

  const epicOption = useMemo(() => {
    if (
      epicAvailable &&
      isEpicMemberInCurrentScope(epicGame, connection) &&
      epicGame
    ) {
      return {
        title: game.title,
        onSelect: () => {
          epicInstallTiming.beginOptions(epicGame.objectId);
          setEpicInstallGame(epicGame);
        },
      };
    }

    if (epicConnected && epicGameMember?.objectId) {
      const epicId = epicGameMember.objectId;
      return {
        title: game.title,
        onSelect: () => {
          void (async () => {
            try {
              const res =
                await globalThis.window.electron.storesStartGameDownload({
                  provider: "epic",
                  storeId: epicId,
                  title: game.title || epicId,
                });
              if (res.ok) {
                showSuccessToast(
                  "Download oficial Epic Games iniciado!"
                );
                void updateLibrary();
                onClose();
              } else {
                showErrorToast(
                  res.error || "Erro ao baixar pela Epic Games."
                );
              }
            } catch (err) {
              showErrorToast(
                err instanceof Error
                  ? err.message
                  : "Erro ao iniciar download na Epic Games."
              );
            }
          })();
        },
      };
    }

    return null;
  }, [
    epicAvailable,
    epicConnected,
    epicGame,
    epicGameMember?.objectId,
    connection,
    game.title,
    navigate,
    onClose,
    showErrorToast,
    showSuccessToast,
    updateLibrary,
  ]);

  const gogGameMember = useMemo(() => {
    if (game.shop === "gog") {
      return { objectId: game.objectId };
    }
    const members = presentation?.members ?? [];
    return (
      members.find(
        (m) =>
          m.shop === "gog" ||
          (m as { source?: string }).source === "gog"
      ) ?? null
    );
  }, [game.objectId, game.shop, presentation?.members]);

  const gogOption = useMemo<SteamDownloadOptionData | null>(() => {
    if (!gogConnected || !gogGameMember?.objectId) return null;
    const gogId = gogGameMember.objectId;
    return {
      title: game.title,
      onSelect: () => {
        void (async () => {
          try {
            const res = await globalThis.window.electron.storesStartGameDownload({
              provider: "gog",
              storeId: gogId,
              title: game.title || gogId,
            });
            if (res.ok) {
              showSuccessToast(
                "Download oficial GOG iniciado!"
              );
              void updateLibrary();
              onClose();
            } else {
              showErrorToast(
                res.error || "Erro ao baixar pelo GOG."
              );
            }
          } catch (err) {
            showErrorToast(
              err instanceof Error
                ? err.message
                : "Erro ao obter download GOG."
            );
          }
        })();
      },
    };
  }, [
    gogConnected,
    gogGameMember?.objectId,
    game.title,
    navigate,
    onClose,
    showErrorToast,
    showSuccessToast,
    updateLibrary,
  ]);

  const isntFirstStep = useMemo(() => {
    return activeStep !== DownloadGameStep.SourceList;
  }, [activeStep]);

  const requestStepChange = useCallback(
    (nextStep: DownloadGameStep) => {
      if (nextStep === activeStep || transitionPhase !== "idle") return;

      if (resetStepFrameHeightTimeoutRef.current !== null) {
        globalThis.window.clearTimeout(resetStepFrameHeightTimeoutRef.current);
        resetStepFrameHeightTimeoutRef.current = null;
      }

      const currentHeight =
        stepFrameRef.current?.getBoundingClientRect().height ??
        activeStepRef.current?.getBoundingClientRect().height ??
        0;

      setStepFrameHeight(currentHeight > 0 ? currentHeight : "auto");
      setPendingStepHeight(null);
      setPendingStep(nextStep);
      setTransitionPhase("exiting");
    },
    [activeStep, transitionPhase]
  );

  const handleNextStep = (option: GameRepack) => {
    const supportedDownloaders = getDownloadersForUris(option.uris || []);
    const externalFallbackUrl = option.sourcePageUrl || option.uris?.[0];
    if (
      game.shop === "pc_port" &&
      supportedDownloaders.length === 0 &&
      externalFallbackUrl?.startsWith("http")
    ) {
      globalThis.window.electron.openExternal(externalFallbackUrl);
      onClose();
      return;
    }

    if (game.shop === "switch1" || game.shop === "switch2") {
      const electronApi = globalThis.window.electron as unknown as {
        nxStartSwitchGameDownload?: (payload: {
          titleId: string;
          title: string;
          generation: "switch1" | "switch2";
          streamUrl?: string;
        }) => Promise<{ ok?: boolean; error?: string }>;
      };
      const switchGame = game as typeof game & { switchTitleId?: string };
      const tid = switchGame.switchTitleId || game.objectId;
      const gen = game.shop === "switch2" ? "switch2" : "switch1";
      void electronApi
        .nxStartSwitchGameDownload?.({
          titleId: tid,
          title: game.title || tid,
          generation: gen,
          streamUrl: option.uris?.[0],
        })
        .then(() => {
          void updateLibrary();
          onClose();
        })
        .catch(() => {});
      return;
    }

    if (isPreparingOptions) {
      setPendingSelectedOption(option);
      return;
    }

    setPendingSelectedOption(null);
    setSelectedOption(option);
    requestStepChange(DownloadGameStep.Options);
  };

  const handleOnBack = () => {
    if (isntFirstStep) requestStepChange(DownloadGameStep.SourceList);
  };

  useNavigationScreenActions(
    isntFirstStep && !isVirtualKeyboardOpen
      ? { press: { b: handleOnBack } }
      : {}
  );

  useEffect(() => {
    if (!visible || !IS_DESKTOP) {
      downloadPathTouchedRef.current = false;
      automaticExtractionTouchedRef.current = false;
      deleteArchiveTouchedRef.current = false;
      setDownloadDirectorySuggestions([]);
      setSelectedDownloadPath("");
      setAutomaticExtractionEnabled(true);
      setDeleteArchiveFilesAfterExtraction(false);
      setPendingSelectedOption(null);
      setIsPreparingOptions(false);
      if (resetStepFrameHeightTimeoutRef.current !== null) {
        globalThis.window.clearTimeout(resetStepFrameHeightTimeoutRef.current);
        resetStepFrameHeightTimeoutRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const buildDownloadDirectorySuggestions = async () => {
      setIsPreparingOptions(true);

      const defaultDownloadsPath =
        await globalThis.window.electron.getDefaultDownloadsPath();
      const resolvedDirectories = resolveDownloadDirectories(
        userPreferences,
        defaultDownloadsPath
      );

      const suggestions = await Promise.all(
        resolvedDirectories.allPaths.map(async (path) => {
          let diskUsage: DiskUsage | null = null;

          try {
            diskUsage = await globalThis.window.electron.getDiskFreeSpace(path);
          } catch {
            diskUsage = null;
          }

          return {
            title: getDownloadDirectoryTitle(path),
            path,
            freeBytes: diskUsage?.free ?? null,
            totalBytes: diskUsage?.total ?? null,
          };
        })
      );

      if (cancelled) return;

      if (!downloadPathTouchedRef.current) {
        setSelectedDownloadPath(resolvedDirectories.defaultPath);
      }

      setDownloadDirectorySuggestions(suggestions);

      if (!automaticExtractionTouchedRef.current) {
        setAutomaticExtractionEnabled(
          userPreferences?.extractFilesByDefault ?? true
        );
      }

      if (!deleteArchiveTouchedRef.current) {
        setDeleteArchiveFilesAfterExtraction(
          userPreferences?.deleteArchiveFilesAfterExtractionByDefault ?? true
        );
      }

      setIsPreparingOptions(false);
    };

    void buildDownloadDirectorySuggestions();

    return () => {
      cancelled = true;
    };
  }, [userPreferences, visible]);

  useEffect(() => {
    return () => {
      if (resetStepFrameHeightTimeoutRef.current !== null) {
        globalThis.window.clearTimeout(resetStepFrameHeightTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!visible || isPreparingOptions || !pendingSelectedOption) return;

    setSelectedOption(pendingSelectedOption);
    requestStepChange(DownloadGameStep.Options);
    setPendingSelectedOption(null);
  }, [isPreparingOptions, pendingSelectedOption, requestStepChange, visible]);

  useLayoutEffect(() => {
    if (pendingStep === null) return;

    const frame = requestAnimationFrame(() => {
      const nextHeight =
        pendingStepMeasureRef.current?.getBoundingClientRect().height ?? 0;

      if (nextHeight > 0) {
        setPendingStepHeight(nextHeight);
      }
    });

    return () => {
      cancelAnimationFrame(frame);
    };
  }, [pendingStep]);

  const handleSelectDownloadPath = useCallback((path: string) => {
    downloadPathTouchedRef.current = true;
    setSelectedDownloadPath(path);
  }, []);

  const handleAutomaticExtractionChange = useCallback((checked: boolean) => {
    automaticExtractionTouchedRef.current = true;
    setAutomaticExtractionEnabled(checked);
  }, []);

  const handleDeleteArchiveFilesAfterExtractionChange = useCallback(
    (checked: boolean) => {
      deleteArchiveTouchedRef.current = true;
      setDeleteArchiveFilesAfterExtraction(checked);
    },
    []
  );

  const handleToggleSource = useCallback((sourceId: string) => {
    setSelectedSources((previousSources) =>
      previousSources.includes(sourceId)
        ? previousSources.filter(
            (previousSource) => previousSource !== sourceId
          )
        : [...previousSources, sourceId]
    );
  }, []);

  const stepTransitionKey =
    activeStep === DownloadGameStep.SourceList ? "source-list" : "options";
  const activeStepContentKey =
    activeStep === DownloadGameStep.SourceList
      ? "source-list"
      : `options-${selectedOption?.id ?? "none"}`;
  const isOptionsScrollEnabled =
    activeStep === DownloadGameStep.Options && transitionPhase === "idle";
  const pendingStepTransitionKey =
    pendingStep === DownloadGameStep.SourceList ? "source-list" : "options";
  const renderSourceListStep = useCallback(
    () => (
      <DownloadGameSourceList
        onClose={onClose}
        steamOption={steamOption}
        epicOption={epicOption}
        gogOption={gogOption}
        onSelectOption={handleNextStep}
        downloadOptions={downloadOptions}
        localDownloadSources={localDownloadSources}
        isCheckingSources={isCheckingSources}
        isLoading={isLoading}
        emptyStateReason={emptyStateReason}
        searchTerm={searchTerm}
        onSearchTermChange={setSearchTerm}
        selectedSources={selectedSources}
        onToggleSource={handleToggleSource}
        selectedSortOption={selectedSortOption}
        onSelectedSortOptionChange={setSelectedSortOption}
      />
    ),
    [
      downloadOptions,
      emptyStateReason,
      handleNextStep,
      handleToggleSource,
      isCheckingSources,
      isLoading,
      localDownloadSources,
      onClose,
      searchTerm,
      selectedSortOption,
      selectedSources,
      steamOption,
      epicOption,
      gogOption,
    ]
  );
  const renderOptionsStep = useCallback(
    (option: GameRepack) => (
      <DownloadGameOptions
        key={option.id}
        game={game}
        option={option}
        visible={visible}
        onClose={onClose}
        downloadDirectorySuggestions={downloadDirectorySuggestions}
        selectedDownloadPath={selectedDownloadPath}
        automaticExtractionEnabled={automaticExtractionEnabled}
        deleteArchiveFilesAfterExtraction={deleteArchiveFilesAfterExtraction}
        onSelectDownloadPath={handleSelectDownloadPath}
        onAutomaticExtractionChange={handleAutomaticExtractionChange}
        onDeleteArchiveFilesAfterExtractionChange={
          handleDeleteArchiveFilesAfterExtractionChange
        }
      />
    ),
    [
      automaticExtractionEnabled,
      deleteArchiveFilesAfterExtraction,
      downloadDirectorySuggestions,
      game,
      handleAutomaticExtractionChange,
      handleDeleteArchiveFilesAfterExtractionChange,
      handleSelectDownloadPath,
      onClose,
      selectedDownloadPath,
      visible,
    ]
  );
  const renderStepContent = useCallback(
    (targetStep: DownloadGameStep, optionOverride?: GameRepack | null) => {
      if (targetStep === DownloadGameStep.SourceList) {
        return renderSourceListStep();
      }

      const option = optionOverride ?? selectedOption;

      return option ? renderOptionsStep(option) : null;
    },
    [renderOptionsStep, renderSourceListStep, selectedOption]
  );

  return (
    <>
      <EpicInstallModal
        game={epicInstallGame}
        onClose={() => setEpicInstallGame(null)}
        onStarted={() => {
          setEpicInstallGame(null);
          void updateLibrary();
          globalThis.window.dispatchEvent(new Event("library-update"));
          onClose();
        }}
      />
      <Modal
        visible={visible}
        onClose={onClose}
        title={game.title}
        description="Pick a repack from your download sources"
        coverImage={game.libraryHeroImageUrl ?? undefined}
        className="download-game-modal"
        initialFocusId="download-game-modal-search-input"
        closeOnB={!isntFirstStep}
        onBack={isntFirstStep ? handleOnBack : undefined}
        animateLayout
        layoutTransition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="download-game-modal__content">
          <motion.div
            ref={stepFrameRef}
            className="download-game-modal__step-frame"
            initial={false}
          >
            <motion.div
              key={activeStepContentKey}
              ref={activeStepRef}
              className={`download-game-modal__step download-game-modal__step--${stepTransitionKey}`}
              data-scroll-enabled={isOptionsScrollEnabled || undefined}
              initial={transitionPhase === "entering" ? { opacity: 0 } : false}
              animate={{
                opacity: transitionPhase === "exiting" ? 0 : 1,
              }}
              transition={{
                opacity: {
                  duration: DOWNLOAD_GAME_STEP_FADE_DURATION_SECONDS,
                  ease: [0.22, 1, 0.36, 1],
                },
              }}
              onAnimationComplete={() => {
                if (transitionPhase === "exiting" && pendingStep !== null) {
                  const measuredPendingHeight =
                    pendingStepHeight ??
                    pendingStepMeasureRef.current?.getBoundingClientRect()
                      .height ??
                    0;

                  setActiveStep(pendingStep);
                  setPendingStep(null);
                  setPendingStepHeight(null);
                  if (measuredPendingHeight > 0) {
                    setStepFrameHeight(measuredPendingHeight);
                  }
                  setTransitionPhase("entering");
                  return;
                }

                if (transitionPhase === "entering") {
                  resetStepFrameHeightTimeoutRef.current =
                    globalThis.window.setTimeout(() => {
                      setTransitionPhase("idle");
                      setStepFrameHeight("auto");
                      resetStepFrameHeightTimeoutRef.current = null;
                    }, DOWNLOAD_GAME_STEP_HEIGHT_DURATION_SECONDS * 1000);
                }
              }}
            >
              {renderStepContent(activeStep)}
            </motion.div>

            {pendingStep != null && (
              <MeasurementContext.Provider value={true}>
                <div
                  ref={pendingStepMeasureRef}
                  className={`download-game-modal__step-measure download-game-modal__step download-game-modal__step--${pendingStepTransitionKey}`}
                  aria-hidden="true"
                >
                  {renderStepContent(pendingStep)}
                </div>
              </MeasurementContext.Provider>
            )}
          </motion.div>
        </div>
      </Modal>
    </>
  );
}
