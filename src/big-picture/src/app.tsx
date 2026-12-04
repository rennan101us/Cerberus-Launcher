import { MusicPlayerOverlay } from "./pages/music/music-player-overlay";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BIG_PICTURE_APP_LAYER_ID,
  BIG_PICTURE_CONTENT_REGION_ID,
  BIG_PICTURE_SHELL_REGION_ID,
  BigPictureCerberusCompanion,
  BigPictureChatDock,
  getBigPictureContentEntryRegionIdFromPathname,
  Header,
} from "./layout";
import { IS_DESKTOP } from "./constants";
import {
  useBigPictureToast,
  useNavigationActions,
  useNavigationScreenActions,
  useUserPreferences,
} from "./hooks";
import { useGamepadPushToTalk } from "./hooks/use-gamepad-push-to-talk";
import {
  HorizontalFocusGroup,
  InputModeProvider,
  NavigationHistoryBridge,
  NavigationLayer,
  NavigationAutoScrollBridge,
  RightStickScrollBridge,
  NavigationInputProvider,
  NavigationStateBridge,
  VerticalFocusGroup,
  BigPictureToastHost,
  CloudGiftNotificationModal,
  VirtualKeyboardProvider,
} from "./components";
import {
  initializeBigPictureDownloadsStore,
  initializeBigPictureNxBuildStore,
  initializeBigPictureRunningGamesStore,
  useBigPictureRunningGamesStore,
  useInputModeStore,
} from "./stores";
import { useGamepadRemapCaptureStore } from "./stores/gamepad-remap-capture.store";
import { isShareButtonPressed } from "./helpers/share-button";
import { BigPictureSteamDepotAuthModal } from "./components/modals";
import { ProviderSetupModal } from "./components/modals/provider-setup-modal";
import { playMessageSound } from "@renderer/pages/chat-window/chat-sounds";
import {
  getAchievementSoundUrl,
  getAchievementSoundVolume,
} from "@renderer/helpers";
import { NavigationAudioService, NavigationService } from "./services";
import { BigPictureI18nBridge, ensureBigPictureI18nResources } from "./i18n";
import { CerberusVoiceCallOverlay } from "@renderer/components/cerberus-voice-call-overlay";
import { EmbeddedCloudPlayerShell } from "@renderer/components/embedded-cloud-player-shell/embedded-cloud-player-shell";
import { AppSplashScreen } from "@renderer/components/splash-screen/app-splash-screen";
import { BigPictureBrowserBar } from "./components/common/big-picture-browser-bar";
import { BigPictureActionFooter } from "./components/common/action-footer";
import { applyBigPictureHighlightAccent } from "./pages/settings/highlight-theme-section";

import "./styles/globals.scss";

export default function App() {
  ensureBigPictureI18nResources();
  useGamepadPushToTalk();

  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { showErrorToast, showSuccessToast, showWarningToast } =
    useBigPictureToast();
  const { setFocusRegion } = useNavigationActions();
  const userPreferences = useUserPreferences();
  const inputMode = useInputModeStore((state) => state.mode);
  const contentRef = useRef<HTMLElement>(null);
  const [splashVisible, setSplashVisible] = useState(true);
  const dismissStartupSplash = useCallback(() => setSplashVisible(false), []);

  useEffect(() => {
    if (splashVisible) return;
    void window.electron.browser.finishSplash();
  }, [splashVisible]);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [pendingRouteFocusPathname, setPendingRouteFocusPathname] = useState<
    string | null
  >(pathname);

  const toggleChat = useCallback(() => {
    if (useGamepadRemapCaptureStore.getState().isCapturing) return;
    setIsProfileMenuOpen(false);
    setIsChatOpen((prev) => !prev);
  }, []);

  const toggleProfileMenu = useCallback(() => {
    if (useGamepadRemapCaptureStore.getState().isCapturing) return;
    setIsChatOpen(false);
    setIsProfileMenuOpen((prev) => !prev);
  }, []);

  useNavigationScreenActions({
    press: {
      start: toggleProfileMenu,
      select: toggleChat,
    },
  });

  useEffect(() => {
    if (!IS_DESKTOP) {
      document.documentElement.style.colorScheme = "dark";
      return;
    }

    initializeBigPictureRunningGamesStore();
    initializeBigPictureDownloadsStore();
    initializeBigPictureNxBuildStore();
  }, []);

  // Share button (Xbox raw 15 / PS5 17) switches between Cerberus and running game window
  useEffect(() => {
    if (!IS_DESKTOP) return;
    let raf = 0;
    let prevShare = false;
    const poll = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const pad = Array.from(pads).find((p) => p && p.connected);
      const share = isShareButtonPressed(pad?.buttons);
      if (share && !prevShare && !document.fullscreenElement) {
        const runningGames =
          useBigPictureRunningGamesStore.getState().runningGamesById;
        const hasRunning = runningGames && Object.keys(runningGames).length > 0;
        if (hasRunning) {
          const firstKey = Object.keys(runningGames)[0];
          void (async () => {
            const focusedStream = await window.electron
              ?.storesFocusStreamWindow?.(firstKey)
              .catch(() => false);
            if (!focusedStream) {
              await window.electron?.minimizeMainWindow?.().catch(() => {});
            }
          })();
        } else if (!useGamepadRemapCaptureStore.getState().isCapturing) {
          globalThis.window.dispatchEvent(
            new Event("cerberus:open-header-search")
          );
        }
      }
      prevShare = share;
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!IS_DESKTOP) return;

    return globalThis.window.electron.onNavigate((path) => {
      if (!path) return;
      if (path.startsWith("/big-picture")) {
        navigate(path);
        return;
      }
      const normalized = path.startsWith("/") ? path : `/${path}`;
      navigate(`/big-picture${normalized === "/" ? "" : normalized}`);
    });
  }, [navigate]);

  useEffect(() => {
    if (!IS_DESKTOP) return;

    const unsubscribeExtractionFailed =
      globalThis.window.electron.onExtractionFailed(
        (_shop, _objectId, failure) => {
          globalThis.window.dispatchEvent(new Event("library-update"));
          if (failure?.reason === "unsupported-format") {
            showErrorToast(
              t("extraction_unsupported_format_title", { ns: "downloads" }),
              {
                message: t("extraction_unsupported_format_description", {
                  ns: "downloads",
                  format: failure.format,
                }),
              }
            );
            return;
          }

          if (failure?.reason === "file-not-found") {
            showErrorToast(
              t("extraction_file_not_found_title", { ns: "downloads" }),
              {
                message: t("extraction_file_not_found_description", {
                  ns: "downloads",
                }),
              }
            );
            return;
          }

          showErrorToast(t("extraction_failed_title", { ns: "downloads" }), {
            message: t("extraction_failed_description", { ns: "downloads" }),
          });
        }
      );

    const unsubscribeExecutableNotFound =
      globalThis.window.electron.onGameExecutableNotFound(() => {
        showErrorToast(
          t("executable_not_found_title", { ns: "game_details" }),
          {
            message: t("executable_not_found_big_picture_description", {
              ns: "game_details",
            }),
          }
        );
      });

    const unsubscribeInstallerClosed =
      globalThis.window.electron.onGameInstallerClosed(
        (_shop, _objectId, executableFound) => {
          globalThis.window.dispatchEvent(new Event("library-update"));
          if (executableFound) {
            showSuccessToast(t("game_installed_title", { ns: "downloads" }), {
              message: t("game_installed_description", { ns: "downloads" }),
              fallbackVisual: "downloads",
            });
            return;
          }

          showWarningToast(
            t("installed_game_not_found_title", { ns: "downloads" }),
            {
              message: t("installed_game_not_found_description", {
                ns: "downloads",
              }),
              fallbackVisual: "downloads",
            }
          );
        }
      );

    const unsubscribeDownloadHalted =
      globalThis.window.electron.onDownloadHalted?.((gameTitle) => {
        globalThis.window.dispatchEvent(new Event("library-update"));
        showErrorToast(t("download_halted_title", { ns: "downloads" }), {
          message: t("download_halted_description", {
            ns: "downloads",
            title: gameTitle,
          }),
          fallbackVisual: "downloads",
        });
      });

    const unsubscribeHardDelete = globalThis.window.electron.onHardDelete?.(
      () => {
        globalThis.window.dispatchEvent(new Event("library-update"));
      }
    );

    const unsubscribeShowToast = globalThis.window.electron.onShowToast?.(
      (toast) => {
        if (!toast?.title) return;
        const options = {
          message: toast.message,
          duration: toast.duration,
        };
        if (toast.type === "error") {
          showErrorToast(toast.title, options);
        } else if (toast.type === "warning") {
          showWarningToast(toast.title, options);
        } else {
          showSuccessToast(toast.title, options);
        }
      }
    );

    const unsubscribeAchievementUnlocked =
      globalThis.window.electron.onAchievementUnlocked?.((suppressSound) => {
        if (suppressSound) return;
        void (async () => {
          try {
            const [soundUrl, volume] = await Promise.all([
              getAchievementSoundUrl(),
              getAchievementSoundVolume(),
            ]);
            if (!soundUrl) return;
            const audio = new Audio(soundUrl);
            audio.volume = volume;
            await audio.play();
          } catch {}
        })();
      });

    const unsubscribeChatMessageSound =
      globalThis.window.electron.onChatMessageSound?.(() => {
        void playMessageSound();
      });

    const unsubscribeNxUpdated =
      globalThis.window.electron.onNxLibraryUpdated?.(() => {
        globalThis.window.dispatchEvent(new Event("library-update"));
      });

    let lastReportedPortPct = -1;
    let lastReportedPortStage = "";
    const unsubscribeNxBuild = globalThis.window.electron.onNxBuildProgress?.(
      (ev) => {
        if (ev.phase === "done") {
          lastReportedPortPct = -1;
          lastReportedPortStage = "";
          showSuccessToast(`Port de "${ev.gameTitle}" concluído!`);
          globalThis.window.dispatchEvent(new Event("library-update"));
        } else if (ev.phase === "error") {
          lastReportedPortPct = -1;
          lastReportedPortStage = "";
          showErrorToast(ev.error || `Falha ao portar "${ev.gameTitle}".`);
        } else if (ev.phase === "cancelled") {
          lastReportedPortPct = -1;
          lastReportedPortStage = "";
          showWarningToast(`Port de "${ev.gameTitle}" cancelado.`);
        } else {
          const pct = Math.max(
            0,
            Math.min(100, Math.round((ev.fraction ?? 0) * 100))
          );
          const stage = ev.stageName || ev.step || "Preparando port...";
          const shouldAnnounce =
            stage !== lastReportedPortStage ||
            lastReportedPortPct < 0 ||
            Math.abs(pct - lastReportedPortPct) >= 5;
          if (shouldAnnounce) {
            lastReportedPortPct = pct;
            lastReportedPortStage = stage;
            globalThis.window.dispatchEvent(
              new CustomEvent("cerberus:announcement", {
                detail: {
                  id: `nx-port-progress-${ev.objectId}`,
                  title: `Portando ${ev.gameTitle} — ${pct}%`,
                  description: stage,
                  variant: "info",
                  durationMs: 6500,
                },
              })
            );
          }
        }
      }
    );

    const onCerberusToast = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          title?: string;
          message?: string;
          type?: "success" | "error" | "warning";
        }>
      ).detail;
      if (!detail?.title) return;
      const options = detail.message ? { message: detail.message } : undefined;
      if (detail.type === "error") {
        showErrorToast(detail.title, options);
      } else if (detail.type === "warning") {
        showWarningToast(detail.title, options);
      } else {
        showSuccessToast(detail.title, options);
      }
    };

    const unsubscribeSocialInvite =
      globalThis.window.electron.onSocialGameInvite?.(({ friend, invite }) => {
        showSuccessToast(`${friend.displayName} convidou para jogar`, {
          message: `${invite.gameTitle} — Abra Amigos para entrar.`,
        });
      });

    globalThis.window.addEventListener("cerberus:toast", onCerberusToast);

    return () => {
      unsubscribeExtractionFailed();
      unsubscribeExecutableNotFound();
      unsubscribeInstallerClosed();
      unsubscribeDownloadHalted?.();
      unsubscribeHardDelete?.();
      unsubscribeShowToast?.();
      unsubscribeAchievementUnlocked?.();
      unsubscribeChatMessageSound?.();
      unsubscribeNxUpdated?.();
      unsubscribeNxBuild?.();
      unsubscribeSocialInvite?.();
      globalThis.window.removeEventListener("cerberus:toast", onCerberusToast);
    };
  }, [showErrorToast, showSuccessToast, showWarningToast, t]);

  useEffect(() => {
    setPendingRouteFocusPathname(pathname);
  }, [pathname]);

  useEffect(() => {
    if (pendingRouteFocusPathname !== pathname) return;

    const entryRegionId =
      getBigPictureContentEntryRegionIdFromPathname(pathname);
    if (!entryRegionId) return;

    const navigation = NavigationService.getInstance();

    const tryFocusEntryRegion = () => {
      const activeEl = globalThis.document.activeElement;
      if (
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement
      ) {
        setPendingRouteFocusPathname(null);
        return true;
      }

      const hasRegion = navigation
        .getRegions()
        .some((region) => region.id === entryRegionId);
      if (!hasRegion) return false;

      const focusedId = setFocusRegion(entryRegionId, "right", {
        preferRememberedFocus: false,
      });

      if (focusedId) {
        setPendingRouteFocusPathname(null);
        return true;
      }
      return false;
    };

    if (tryFocusEntryRegion()) return;

    return navigation.subscribe(() => {
      tryFocusEntryRegion();
    });
  }, [pathname, pendingRouteFocusPathname, setFocusRegion]);

  useEffect(() => {
    if (!userPreferences?.highlightTheme) return;
    applyBigPictureHighlightAccent(
      userPreferences.highlightTheme,
      userPreferences.customHighlightColor ?? undefined
    );
  }, [userPreferences?.highlightTheme, userPreferences?.customHighlightColor]);

  useEffect(() => {
    NavigationAudioService.getInstance().setEnabled(
      (userPreferences?.bigPictureSoundsEnabled ?? true) &&
        inputMode === "gamepad"
    );
  }, [userPreferences?.bigPictureSoundsEnabled, inputMode]);

  return (
    <Fragment>
      <NavigationStateBridge />
      <NavigationAutoScrollBridge />
      <RightStickScrollBridge />
      <NavigationHistoryBridge />

      <NavigationInputProvider>
        {splashVisible ? (
          <AppSplashScreen
            minDurationMs={5000}
            compact
            onDismissed={dismissStartupSplash}
          />
        ) : null}

        <div
          style={{
            display: "flex",
            flexDirection: "row",
            width: "100%",
            height: "100%",
            overflow: "hidden",
            position: "relative",
          }}
        >
          <div id="big-picture" style={{ flex: "1 1 0", minWidth: 0 }}>
            <BigPictureI18nBridge />

            {!splashVisible ? (
              <NavigationLayer
                layerId={BIG_PICTURE_APP_LAYER_ID}
                rootRegionId={BIG_PICTURE_SHELL_REGION_ID}
                initialFocusRegionId={BIG_PICTURE_CONTENT_REGION_ID}
              >
                <HorizontalFocusGroup
                  regionId={BIG_PICTURE_SHELL_REGION_ID}
                  autoScrollMode="auto"
                  asChild
                >
                  <div className="big-picture__app">
                    <VerticalFocusGroup
                      regionId={BIG_PICTURE_CONTENT_REGION_ID}
                      autoScrollMode="auto"
                      asChild
                    >
                      <div className="big-picture__layout">
                        <Header
                          isChatOpen={isChatOpen}
                          onToggleChat={toggleChat}
                          isProfileMenuOpen={isProfileMenuOpen}
                          onProfileMenuOpenChange={setIsProfileMenuOpen}
                        />
                        <div className="big-picture__browser-chrome">
                          <BigPictureBrowserBar contentRef={contentRef} />
                        </div>

                        <article
                          ref={contentRef}
                          className="big-picture__content"
                        >
                          <Outlet />
                        </article>

                        <VirtualKeyboardProvider />
                        <BigPictureActionFooter />
                      </div>
                    </VerticalFocusGroup>
                  </div>
                </HorizontalFocusGroup>
              </NavigationLayer>
            ) : null}

            <InputModeProvider />
            <BigPictureToastHost />
            <BigPictureSteamDepotAuthModal />
            <ProviderSetupModal splashVisible={splashVisible} />
            <CloudGiftNotificationModal />
            <CerberusVoiceCallOverlay />
            {!splashVisible ? (
              <BigPictureCerberusCompanion
                isChatOpen={isChatOpen}
                onOpenCerberusChat={() => setIsChatOpen(true)}
              />
            ) : null}
            <EmbeddedCloudPlayerShell />
            {!splashVisible && <MusicPlayerOverlay />}
          </div>
          <BigPictureChatDock
            open={isChatOpen}
            onClose={() => setIsChatOpen(false)}
          />
        </div>
      </NavigationInputProvider>
    </Fragment>
  );
}
