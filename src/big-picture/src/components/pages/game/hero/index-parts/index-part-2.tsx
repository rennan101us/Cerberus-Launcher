import { ArchiveIcon, DownloadSimpleIcon, FileIcon, GearIcon, HourglassIcon, HeartIcon, PlayIcon, PlusCircleIcon, StarIcon, TrophyIcon, WrenchIcon, XCircleIcon } from "@phosphor-icons/react";
import { isCloudSaveV2Eligible, isLibraryGameDownloading } from "@shared";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FocusOverrides, FocusOverrideTarget } from "src/big-picture/src/services/navigation.service";
import { animateNavigationScrollForElement, resolvePreferredGameAssets } from "../../../../../helpers";
import { useDominantColor } from "../../../../../hooks";
import { useBigPictureDownloadsStore, useBigPictureNxBuildStore, useNavigationStore } from "../../../../../stores";
import { BIG_PICTURE_SIDEBAR_ITEM_IDS } from "../../../../../layout";
import { AnimatedHeroImage, Button, Divider, FocusItem, HorizontalFocusGroup, Typography } from "../../../../common";
import { GAME_HERO_ACHIEVEMENTS_ID, GAME_HERO_ACTIONS_REGION_ID, GAME_HERO_DOWNLOAD_OPTIONS_ID, GAME_HERO_OPEN_CLOUD_SAVE_ID, GAME_HERO_OPEN_SETTINGS_ID, GAME_HERO_PORT_GAME_ID, GAME_HERO_PRIMARY_ACTION_ID, GAME_HERO_TOGGLE_FAVORITE_ID } from "../../navigation";
import { BigPictureCloudSaveHeroButton } from "../../cloud-save-v2";
import { useHeroBackgroundLayers } from "../../../library/hero/use-hero-background-layers";
import cn from "classnames";
import "../../../library/hero/hero.scss";
import { getFavoriteLeftTargetId, getSettingsLeftTargetId } from "./index-part-1";
import type { HeroProps } from "./index-part-1";

export function Hero({
  shopDetails,
  game,
  downloadGame = game,
  isGameRunning,
  isFavorite,
  toggleFavorite,
  isBacklog = false,
  toggleBacklog,
  onPlay,
  onDownload,
  onPortGame,
  installStep = null,
  installerProgress = null,
  onInstall,
  onExtract,
  onSelectExecutable,
  onAddToLibrary,
  onOpenDownloadOptions,
  onOpenSettings,
  onClose,
  isAddingToLibrary,
  canAddToLibrary,
  achievementsCount = null,
  metacriticScore = null,
  onOpenAchievements,
  downNavigationTarget,
  sidebarEntryTarget,
}: Readonly<HeroProps>) {
  const { t } = useTranslation("game_details");
  const heroRef = useRef<HTMLElement | null>(null);
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);

  // The hero is the top of the page, so focusing any of its actions should show
  // it whole rather than stopping wherever it first becomes visible.
  useEffect(() => {
    const hero = heroRef.current;

    if (!hero || !currentFocusId) return;

    const focusedElement = document.getElementById(currentFocusId);

    if (!focusedElement || !hero.contains(focusedElement)) return;

    animateNavigationScrollForElement(hero, { top: 0 });
  }, [currentFocusId]);

  const preferredAssets = useMemo(
    () => resolvePreferredGameAssets(game, shopDetails.assets),
    [game, shopDetails.assets]
  );
  const [failedHeroUrls, setFailedHeroUrls] = useState<string[]>([]);
  const [logoFailed, setLogoFailed] = useState(false);

  const heroAssetKey = `${game?.id ?? ""}:${shopDetails.objectId ?? ""}:${preferredAssets.heroSrc ?? ""}`;
  useEffect(() => {
    setFailedHeroUrls([]);
    setLogoFailed(false);
  }, [heroAssetKey]);

  const activeHeroSrc = useMemo(() => {
    const candidates = [
      preferredAssets.heroSrc,
      preferredAssets.landscapeSrc,
      preferredAssets.coverSrc,
      shopDetails.screenshots?.[0]?.path_full,
      shopDetails.screenshots?.[0]?.path_thumbnail,
      preferredAssets.iconSrc,
    ].filter((u): u is string => Boolean(u && u.trim()));

    const unique = Array.from(new Set(candidates));
    return unique.find((url) => !failedHeroUrls.includes(url)) ?? null;
  }, [
    failedHeroUrls,
    preferredAssets.coverSrc,
    preferredAssets.heroSrc,
    preferredAssets.iconSrc,
    preferredAssets.landscapeSrc,
    shopDetails.screenshots,
  ]);

  const dominantColor = useDominantColor(activeHeroSrc);
  const { backgroundLayers, getLayerEventHandlers } = useHeroBackgroundLayers(
    activeHeroSrc
  );
  const heroDownNavigationTarget = useMemo<FocusOverrideTarget>(
    () => downNavigationTarget ?? { type: "block" },
    [downNavigationTarget]
  );
  const isPlayableClassicsGame =
    game?.shop === "launchbox" && (game.discs?.length ?? 0) > 0;
  const isDownloading = isLibraryGameDownloading(downloadGame);
  const lastDownloadPacket = useBigPictureDownloadsStore((s) => s.lastPacket);
  const downloadGameId = downloadGame
    ? `${downloadGame.shop}:${downloadGame.objectId}`
    : null;
  const liveDownloadPacket =
    downloadGameId && lastDownloadPacket?.gameId === downloadGameId
      ? lastDownloadPacket
      : null;
  const rawDownloadProgress =
    liveDownloadPacket?.progress ?? downloadGame?.download?.progress ?? 0;
  const downloadPct = isDownloading
    ? Math.max(0, Math.min(100, Math.round(rawDownloadProgress * 100)))
    : 0;
  const nxBuildJob = useBigPictureNxBuildStore((s) => s.activeJob);
  const isSwitchPortingThisGame = Boolean(
    game &&
      (game.shop === "switch1" || game.shop === "switch2") &&
      nxBuildJob &&
      nxBuildJob.objectId === game.objectId &&
      nxBuildJob.phase !== "done" &&
      nxBuildJob.phase !== "error" &&
      nxBuildJob.phase !== "cancelled"
  );
  const switchPortPct = isSwitchPortingThisGame
    ? Math.max(0, Math.min(100, Math.round((nxBuildJob?.fraction ?? 0) * 100)))
    : 0;
  const hasPrimaryAction =
    isGameRunning ||
    Boolean(game?.executablePath) ||
    isPlayableClassicsGame ||
    Boolean(game) ||
    canAddToLibrary;
  const shouldShowCatalogActions = !game && canAddToLibrary;
  const shouldShowFavoriteButton = Boolean(game);
  const shouldShowCloudSaveButton =
    !!game && isCloudSaveV2Eligible(game.shop, game.platform);
  const hasAchievementsButton = Boolean(
    achievementsCount && achievementsCount.total > 0
  );
  const lastActionRightTarget = useMemo<FocusOverrideTarget>(
    () =>
      hasAchievementsButton
        ? { type: "item", itemId: GAME_HERO_ACHIEVEMENTS_ID }
        : (sidebarEntryTarget ?? { type: "block" }),
    [hasAchievementsButton, sidebarEntryTarget]
  );
  const favoriteLeftTargetId = getFavoriteLeftTargetId(
    shouldShowCloudSaveButton,
    shouldShowFavoriteButton,
    shouldShowCatalogActions,
    hasPrimaryAction
  );

  const GAME_HERO_TOGGLE_BACKLOG_ID = "game-hero-toggle-backlog";
  const toggleFavoriteNavigationOverrides: FocusOverrides = {
    left: {
      type: "item",
      itemId: favoriteLeftTargetId,
    },
    right: toggleBacklog
      ? { type: "item", itemId: GAME_HERO_TOGGLE_BACKLOG_ID }
      : lastActionRightTarget,
    down: heroDownNavigationTarget,
  };
  const toggleBacklogNavigationOverrides: FocusOverrides = {
    left: {
      type: "item",
      itemId: GAME_HERO_TOGGLE_FAVORITE_ID,
    },
    right: lastActionRightTarget,
    down: heroDownNavigationTarget,
  };
  const cloudSaveNavigationOverrides: FocusOverrides = {
    left: {
      type: "item",
      itemId: GAME_HERO_OPEN_SETTINGS_ID,
    },
    right: shouldShowFavoriteButton
      ? {
          type: "item",
          itemId: GAME_HERO_TOGGLE_FAVORITE_ID,
        }
      : lastActionRightTarget,
    down: heroDownNavigationTarget,
  };

  const libraryGameAction = useMemo<{
    label: string;
    icon: ReactNode;
    onClick?: () => void;
    disabled: boolean;
  }>(() => {
    if (installStep === "checking") {
      return {
        label: t("checking_files", { ns: "downloads" }),
        icon: <HourglassIcon size={24} />,
        disabled: true,
      };
    }

    if (installStep === "extracting") {
      return {
        label: t("extracting"),
        icon: <ArchiveIcon size={24} />,
        disabled: true,
      };
    }

    if (installStep === "extract") {
      return {
        label: t("extract", { ns: "downloads" }),
        icon: <ArchiveIcon size={24} />,
        onClick: onExtract,
        disabled: false,
      };
    }

    if (installStep === "installing") {
      const installingLabel =
        installerProgress !== null
          ? `${t("installing", { ns: "downloads" })} ${Math.round(installerProgress)}%`
          : t("installing", { ns: "downloads" });
      return {
        label: installingLabel,
        icon: <HourglassIcon size={24} />,
        disabled: true,
      };
    }

    if (installStep === "install") {
      return {
        label: t("install"),
        icon: <DownloadSimpleIcon size={24} />,
        onClick: onInstall,
        disabled: false,
      };
    }

    if (installStep === "select-executable") {
      return {
        label: t("select_executable", { ns: "downloads" }),
        icon: <FileIcon size={24} />,
        onClick: onSelectExecutable,
        disabled: false,
      };
    }

    if (
      game?.shop === "xbox" ||
      game?.shop === "luna" ||
      game?.shop === "geforce_now"
    ) {
      return {
        label: "Play in Cloud",
        icon: <PlayIcon size={24} weight="fill" />,
        onClick: onPlay,
        disabled: false,
      };
    }

    if ((game?.shop === "switch1" || game?.shop === "switch2") && onPortGame) {
      if (isSwitchPortingThisGame && nxBuildJob) {
        const stageNum = Math.max(
          0,
          Math.min(8, Math.round((switchPortPct / 100) * 8))
        );
        return {
          label: `Porting etapa ${stageNum}/8...`,
          icon: <WrenchIcon size={24} />,
          onClick: undefined,
          disabled: true,
        };
      }
      return {
        label: "Port Game",
        icon: <WrenchIcon size={24} />,
        onClick: onPortGame,
        disabled: false,
      };
    }

    if (isDownloading) {
      return {
        label: `${downloadPct}% Baixado`,
        icon: <DownloadSimpleIcon size={24} />,
        onClick: onDownload,
        disabled: true,
      };
    }

    return {
      label: "Download Game",
      icon: <DownloadSimpleIcon size={24} />,
      onClick: onDownload,
      disabled: false,
    };
  }, [
    downloadPct,
    game?.shop,
    installStep,
    installerProgress,
    isDownloading,
    isSwitchPortingThisGame,
    nxBuildJob,
    onExtract,
    onDownload,
    onInstall,
    onPlay,
    onPortGame,
    onSelectExecutable,
    switchPortPct,
    t,
  ]);

  const { primaryActionButton, downloadOptionsButton, settingsButton } =
    useMemo(() => {
      const primaryActionRightTarget = shouldShowCatalogActions
        ? {
            type: "item" as const,
            itemId: GAME_HERO_DOWNLOAD_OPTIONS_ID,
          }
        : shouldShowFavoriteButton
          ? {
              type: "item" as const,
              itemId: GAME_HERO_OPEN_SETTINGS_ID,
            }
          : lastActionRightTarget;
      const primaryActionNavigationOverrides: FocusOverrides = {
        left: {
          type: "item",
          itemId: BIG_PICTURE_SIDEBAR_ITEM_IDS.home,
        },
        right: primaryActionRightTarget,
        down: heroDownNavigationTarget,
      };
      const downloadOptionsNavigationOverrides: FocusOverrides = {
        left: {
          type: "item",
          itemId: GAME_HERO_PRIMARY_ACTION_ID,
        },
        right: shouldShowFavoriteButton
          ? {
              type: "item",
              itemId: GAME_HERO_OPEN_SETTINGS_ID,
            }
          : lastActionRightTarget,
        down: heroDownNavigationTarget,
      };
      const settingsLeftTargetId = getSettingsLeftTargetId(
        shouldShowCatalogActions,
        hasPrimaryAction
      );
      const settingsNavigationOverrides: FocusOverrides = {
        left: {
          type: "item",
          itemId: settingsLeftTargetId,
        },
        right: shouldShowCloudSaveButton
          ? {
              type: "item" as const,
              itemId: GAME_HERO_OPEN_CLOUD_SAVE_ID,
            }
          : shouldShowFavoriteButton
            ? {
                type: "item" as const,
                itemId: GAME_HERO_TOGGLE_FAVORITE_ID,
              }
            : lastActionRightTarget,
        down: heroDownNavigationTarget,
      };

      if (isGameRunning) {
        return {
          primaryActionButton: (
            <Button
              focusId={GAME_HERO_PRIMARY_ACTION_ID}
              focusNavigationOverrides={primaryActionNavigationOverrides}
              variant="primary"
              icon={<XCircleIcon size={24} />}
              onClick={onClose}
            >
              Close Game
            </Button>
          ),
          downloadOptionsButton: null,
          settingsButton: shouldShowFavoriteButton ? (
            <Button
              focusId={GAME_HERO_OPEN_SETTINGS_ID}
              focusNavigationOverrides={settingsNavigationOverrides}
              variant="secondary"
              aria-label={t("options")}
              icon={<GearIcon size={24} />}
              onClick={onOpenSettings}
            >
              {t("options")}
            </Button>
          ) : null,
        };
      }

      if (
        game?.executablePath ||
        game?.switchPortedAppPath ||
        isPlayableClassicsGame
      ) {
        const isSwitchPorted =
          (game?.shop === "switch1" || game?.shop === "switch2") &&
          Boolean(onPortGame);

        const playRightTarget = isSwitchPorted
          ? {
              type: "item" as const,
              itemId: GAME_HERO_PORT_GAME_ID,
            }
          : primaryActionRightTarget;

        const playNavigationOverrides: FocusOverrides = {
          ...primaryActionNavigationOverrides,
          right: playRightTarget,
        };

        const portGameNavigationOverrides: FocusOverrides = {
          left: {
            type: "item",
            itemId: GAME_HERO_PRIMARY_ACTION_ID,
          },
          right: shouldShowFavoriteButton
            ? {
                type: "item",
                itemId: GAME_HERO_OPEN_SETTINGS_ID,
              }
            : lastActionRightTarget,
          down: heroDownNavigationTarget,
        };

        const portedSettingsNavigationOverrides: FocusOverrides = isSwitchPorted
          ? {
              ...settingsNavigationOverrides,
              left: {
                type: "item",
                itemId: GAME_HERO_PORT_GAME_ID,
              },
            }
          : settingsNavigationOverrides;

        return {
          primaryActionButton: (
            <Button
              focusId={GAME_HERO_PRIMARY_ACTION_ID}
              focusNavigationOverrides={playNavigationOverrides}
              variant="primary"
              color={dominantColor ?? undefined}
              iconPosition="right"
              icon={<PlayIcon size={24} weight="fill" />}
              onClick={onPlay}
            >
              Launch Game
            </Button>
          ),
          downloadOptionsButton: isSwitchPorted ? (
            <Button
              focusId={GAME_HERO_PORT_GAME_ID}
              focusNavigationOverrides={portGameNavigationOverrides}
              variant="secondary"
              icon={<WrenchIcon size={24} />}
              onClick={onPortGame}
            >
              Port Game
            </Button>
          ) : null,
          settingsButton: shouldShowFavoriteButton ? (
            <Button
              focusId={GAME_HERO_OPEN_SETTINGS_ID}
              focusNavigationOverrides={portedSettingsNavigationOverrides}
              variant="secondary"
              aria-label={t("options")}
              icon={<GearIcon size={24} />}
              onClick={onOpenSettings}
            >
              {t("options")}
            </Button>
          ) : null,
        };
      }

      if (game) {
        const isPortProgressButton = isSwitchPortingThisGame && Boolean(nxBuildJob);
        const progressPct = isPortProgressButton
          ? switchPortPct
          : isDownloading
            ? downloadPct
            : null;
        const progressFillColor = isPortProgressButton
          ? "var(--accent, #16b195)"
          : (dominantColor ?? "var(--bp-highlight, var(--accent, #16b195))");
        return {
          primaryActionButton: (
            <Button
              focusId={GAME_HERO_PRIMARY_ACTION_ID}
              focusNavigationOverrides={primaryActionNavigationOverrides}
              variant="primary"
              color={dominantColor ?? undefined}
              icon={libraryGameAction.icon}
              onClick={libraryGameAction.onClick}
              disabled={libraryGameAction.disabled}
              style={
                progressPct !== null
                  ? {
                      background: `linear-gradient(90deg, ${progressFillColor} ${progressPct}%, rgba(255, 255, 255, 0.14) ${progressPct}%)`,
                      transition: "background 0.25s ease",
                      opacity: 1,
                    }
                  : undefined
              }
            >
              {libraryGameAction.label}
            </Button>
          ),
          downloadOptionsButton: null,
          settingsButton: (
            <Button
              focusId={GAME_HERO_OPEN_SETTINGS_ID}
              focusNavigationOverrides={settingsNavigationOverrides}
              variant="secondary"
              aria-label={t("options")}
              icon={<GearIcon size={24} />}
              onClick={onOpenSettings}
            >
              {t("options")}
            </Button>
          ),
        };
      }

      if (!canAddToLibrary) {
        return {
          primaryActionButton: null,
          downloadOptionsButton: null,
          settingsButton: null,
        };
      }

      return {
        primaryActionButton: (
          <Button
            focusId={GAME_HERO_PRIMARY_ACTION_ID}
            focusNavigationOverrides={primaryActionNavigationOverrides}
            variant="primary"
            color={dominantColor ?? undefined}
            icon={<PlusCircleIcon size={24} />}
            onClick={onAddToLibrary}
            loading={isAddingToLibrary}
          >
            Add to Library
          </Button>
        ),
        downloadOptionsButton: (
          <Button
            focusId={GAME_HERO_DOWNLOAD_OPTIONS_ID}
            focusNavigationOverrides={downloadOptionsNavigationOverrides}
            variant="secondary"
            icon={<DownloadSimpleIcon size={24} />}
            onClick={onOpenDownloadOptions}
          >
            Download Game
          </Button>
        ),
        settingsButton: null,
      };
    }, [
      canAddToLibrary,
      dominantColor,
      downloadPct,
      game,
      hasPrimaryAction,
      heroDownNavigationTarget,
      isAddingToLibrary,
      isDownloading,
      isGameRunning,
      isPlayableClassicsGame,
      isSwitchPortingThisGame,
      nxBuildJob,
      onAddToLibrary,
      onClose,
      libraryGameAction,
      onOpenDownloadOptions,
      onOpenSettings,
      onPlay,
      shouldShowCatalogActions,
      shouldShowCloudSaveButton,
      shouldShowFavoriteButton,
      switchPortPct,
      lastActionRightTarget,
      t,
    ]);

  return (
    <section
      ref={heroRef}
      className="game-page__hero-shell"
      data-suppress-navigation-autoscroll="true"
    >
      {backgroundLayers.map((layer) => {
        const layerHandlers = getLayerEventHandlers(layer);

        return (
          <div
            key={layer.key}
            className={cn(
              `game-page__hero-bg-layer game-page__hero-bg-layer--${layer.role}`,
              layer.isVisible && "game-page__hero-bg-layer--visible"
            )}
            onTransitionEnd={layerHandlers.onTransitionEnd}
          >
            <AnimatedHeroImage
              className="game-page__hero"
              imageUrl={layer.imageUrl}
              onLoad={layerHandlers.onLoad}
              onError={() => {
                layerHandlers.onError();
                if (layer.imageUrl) {
                  setFailedHeroUrls((prev) =>
                    prev.includes(layer.imageUrl)
                      ? prev
                      : [...prev, layer.imageUrl]
                  );
                }
              }}
            />
          </div>
        );
      })}

      <div className="game-page__hero-overlay">
        {preferredAssets.logoSrc && !logoFailed ? (
          <img
            src={preferredAssets.logoSrc}
            alt={preferredAssets.title}
            className="game-page__hero-logo"
            onError={() => setLogoFailed(true)}
          />
        ) : (
          <h1 className="game-page__hero-title">{preferredAssets.title}</h1>
        )}

        <Typography
          className="game-page__hero-description"
          dangerouslySetInnerHTML={{
            __html: shopDetails.short_description || "",
          }}
        />

        <HorizontalFocusGroup
          regionId={GAME_HERO_ACTIONS_REGION_ID}
          className="game-page__hero-actions"
        >
          {primaryActionButton}
          {downloadOptionsButton}

          {primaryActionButton && settingsButton && (
            <div className="game-page__hero-action-divider">
              <Divider orientation="vertical" color="var(--text-secondary)" />
            </div>
          )}

          {settingsButton}

          {shouldShowCloudSaveButton && (
            <BigPictureCloudSaveHeroButton
              focusNavigationOverrides={cloudSaveNavigationOverrides}
            />
          )}

          {shouldShowFavoriteButton && (
            <Button
              variant="secondary"
              size="icon"
              aria-label={
                isFavorite ? "Remove from favorites" : "Add to favorites"
              }
              onClick={() => toggleFavorite()}
              focusId={GAME_HERO_TOGGLE_FAVORITE_ID}
              focusNavigationOverrides={toggleFavoriteNavigationOverrides}
            >
              {isFavorite ? (
                <HeartIcon size={24} weight="fill" />
              ) : (
                <HeartIcon size={24} />
              )}
            </Button>
          )}

          {shouldShowFavoriteButton && toggleBacklog && (
            <Button
              variant="secondary"
              size="icon"
              aria-label={
                isBacklog ? "Remover do Backlog" : "Adicionar ao Backlog"
              }
              onClick={() => toggleBacklog()}
              focusId={GAME_HERO_TOGGLE_BACKLOG_ID}
              focusNavigationOverrides={toggleBacklogNavigationOverrides}
            >
              {isBacklog ? (
                <StarIcon size={24} weight="fill" />
              ) : (
                <StarIcon size={24} />
              )}
            </Button>
          )}
        </HorizontalFocusGroup>

        {(achievementsCount && achievementsCount.total > 0) ||
        typeof metacriticScore === "number" ? (
          <div
            className="hero__stats"
            style={{
              position: "absolute",
              right: "calc(var(--spacing-unit) * 16)",
              bottom: "calc(var(--spacing-unit) * 10)",
              zIndex: 2,
              display: "flex",
              alignItems: "center",
              gap: "calc(var(--spacing-unit) * 6)",
            }}
          >
            {achievementsCount && achievementsCount.total > 0 ? (
              <FocusItem
                id={GAME_HERO_ACHIEVEMENTS_ID}
                navigationOverrides={{
                  left: {
                    type: "region",
                    regionId: GAME_HERO_ACTIONS_REGION_ID,
                    entryDirection: "left",
                    preferRememberedFocus: true,
                  },
                  right: sidebarEntryTarget ?? { type: "block" },
                  down: heroDownNavigationTarget,
                }}
                actions={{
                  primary: () => onOpenAchievements?.(),
                }}
                asChild
              >
                <button
                  type="button"
                  className="hero__stat hero__stat--achievements hero__stat--interactive"
                  onClick={() => onOpenAchievements?.()}
                  style={{
                    cursor: onOpenAchievements ? "pointer" : "default",
                  }}
                >
                  <div className="hero__stat__value">
                    <TrophyIcon size={28} />
                    <span>{`${achievementsCount.unlocked} / ${achievementsCount.total}`}</span>
                  </div>
                  <div className="hero__stat__label">Achievements</div>
                </button>
              </FocusItem>
            ) : null}

            {typeof metacriticScore === "number" ? (
              <div className="hero__stat hero__stat--metacritic">
                <div
                  className="hero__stat__value"
                  style={{
                    color:
                      metacriticScore >= 75
                        ? "#10b981"
                        : metacriticScore >= 50
                          ? "#facc15"
                          : "#ef4444",
                    fontWeight: 800,
                  }}
                >
                  <span>{metacriticScore}</span>
                </div>
                <div className="hero__stat__label">Metacritic</div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
