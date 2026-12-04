import { Notification, WebContentsView, session } from "electron";
import { logger } from "@main/services/logger";
import { PowerSaveBlockerManager } from "@main/services/power-save-blocker";
import { WindowManager } from "@main/services/window-manager";
import { generateQueueDetectorScript, parseQueueConsoleMessage } from "../cloud-queue-detector";
import { MacOsAwdlGuard } from "../macos-awdl-guard";
import type { CloudQueueState } from "@types";
import { EmbeddedCloudPlayerImplLayer1 } from "./embedded-cloud-player-layer-1";
import { GEFORCE_NOW_USER_AGENT, configureGeForceNowSession } from "./embedded-cloud-player-shared";
import type { OpenEmbeddedSessionOptions } from "./embedded-cloud-player-shared";

export class EmbeddedCloudPlayerImplLayer2 extends EmbeddedCloudPlayerImplLayer1 {
  public async openSession(options: OpenEmbeddedSessionOptions): Promise<void> {
    const mainWindow = WindowManager.mainWindow;
    if (!mainWindow || mainWindow.isDestroyed()) {
      throw new Error("Janela principal do Cerberus não está disponível.");
    }

    // If same game is already active, just reveal & focus it inside Cerberus.app
    if (
      this.view &&
      this.state?.active &&
      options.mode === "game" &&
      options.gameKey &&
      this.state.gameKey === options.gameKey
    ) {
      this.setVisible(true);
      this.view.webContents.focus();
      return;
    }

    // Close any previous embedded session cleanly before starting a new one
    if (this.view || this.state?.active) {
      await this.closeSession();
    }

    const customSession = session.fromPartition(options.partition);
    this.activeSession = customSession;

    if (options.shop === "geforce_now") {
      configureGeForceNowSession(customSession, this.storage);
    }

    const gfnSettings = this.storage.getGeForceNowSettings();
    let awdlDisabled = false;
    if (
      options.shop === "geforce_now" &&
      options.mode === "game" &&
      gfnSettings.macosAwdlAntiLag
    ) {
      awdlDisabled = await MacOsAwdlGuard.acquire();
    }

    const view = new WebContentsView({
      webPreferences: {
        session: customSession,
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
        plugins: true,
      },
    });

    view.webContents.setUserAgent(GEFORCE_NOW_USER_AGENT);
    view.setBackgroundColor("#090b0f");

    // Allow OAuth popups (Google, Microsoft/Hotmail, NVIDIA, Apple) to open as a
    // real child window sharing the SAME persistent session so window.opener works.
    // Non-OAuth links load inside the embedded view.
    view.webContents.setWindowOpenHandler(({ url }) => {
      if (
        /^https?:\/\/(accounts\.google\.com|login\.nvidia\.com|login\.live\.com|login\.microsoftonline\.com|appleid\.apple\.com)/i.test(
          url
        )
      ) {
        return {
          action: "allow",
          overrideBrowserWindowOptions: {
            width: 540,
            height: 700,
            autoHideMenuBar: true,
            webPreferences: {
              session: customSession,
              sandbox: true,
              nodeIntegration: false,
              contextIsolation: true,
            },
          },
        };
      }
      if (/^https?:\/\//i.test(url)) {
        void view.webContents.loadURL(url).catch(() => {});
      }
      return { action: "deny" };
    });

    this.view = view;
    this.onClosedCallback = options.onClosed ?? null;
    const startedAt = performance.now();

    this.state = {
      active: true,
      visible: true,
      mode: options.mode,
      shop: options.shop,
      gameKey: options.gameKey,
      objectId: options.objectId,
      title: options.title,
      url: options.url,
      isMuted: false,
      isFullscreen: mainWindow.isFullScreen(),
      awdlDisabled,
      inactivityWarning: false,
      startedAt,
    };

    mainWindow.contentView.addChildView(view);
    const contentBounds = mainWindow.getContentBounds();
    this.lastBounds = {
      x: 0,
      y: 86,
      width: Math.max(320, contentBounds.width),
      height: Math.max(240, contentBounds.height - 86),
    };
    view.setBounds(this.lastBounds);

    if (options.mode === "game" && options.gameKey) {
      PowerSaveBlockerManager.markCompatibilityLaunchStarted(options.gameKey);
      WindowManager.sendToAppWindows("on-games-running");

      const initialQueueState: CloudQueueState = {
        active: true,
        gameKey: options.gameKey,
        title: options.title,
        shop: options.shop,
        serverRegion: "auto",
        serverRegionLabel:
          gfnSettings.serverRegion === "auto"
            ? "GeForce NOW (Auto)"
            : `GeForce NOW (${gfnSettings.serverRegion})`,
        rawStatusText: "Carregando GeForce NOW...",
        isReady: false,
        startedAt,
      };
      WindowManager.sendToAppWindows("on-cloud-queue-update", initialQueueState);

      view.webContents.on("console-message", (_event, _level, message) => {
        const parsed = parseQueueConsoleMessage(message);
        if (!parsed) return;

        if (parsed.type === "stream-ready" || parsed.isReady) {
          initialQueueState.isReady = true;
          initialQueueState.rawStatusText = "Rig pronto para jogar!";
          WindowManager.sendToAppWindows("on-cloud-queue-update", initialQueueState);
          if (this.state && !this.state.visible) {
            this.setVisible(true);
          }
        } else if (parsed.type === "queue-update") {
          initialQueueState.queuePosition = parsed.queuePosition;
          initialQueueState.estimatedWaitMinutes = parsed.estimatedWaitMinutes;
          initialQueueState.rawStatusText =
            parsed.rawStatusText || initialQueueState.rawStatusText;
          WindowManager.sendToAppWindows("on-cloud-queue-update", initialQueueState);
        }
      });
    }

    // Monitor page title for inactivity warning ("Game ending in 60s") — GeForce-Infinity pattern
    view.webContents.on("page-title-updated", (_event, title) => {
      if (!this.state) return;
      const lower = (title || "").toLowerCase();
      const isInactivity =
        lower.includes("game ending in 60s") ||
        lower.includes("ending in 60") ||
        lower.includes("inactivity");

      if (isInactivity && Date.now() - this.inactivityNotifiedAt > 30000) {
        this.inactivityNotifiedAt = Date.now();
        this.state.inactivityWarning = true;
        this.broadcastState();

        const currentSettings = this.storage.getGeForceNowSettings();
        if (currentSettings.inactivityNotification && Notification.isSupported()) {
          new Notification({
            title: "GeForce NOW — Aviso de Inatividade",
            body: `Sua sessão em "${this.state.title}" será encerrada em 60 segundos por inatividade!`,
          }).show();
        }
        if (
          currentSettings.inactivityNotification &&
          currentSettings.autoRefocusOnInactivity
        ) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
          this.setVisible(true);
        }
      } else if (!isInactivity && this.state.inactivityWarning) {
        this.state.inactivityWarning = false;
        this.broadcastState();
      }
    });

    // Persist cookies & check auth on load
    view.webContents.on("did-finish-load", () => {
      void customSession.cookies.flushStore();
      if (options.mode === "game") {
        view.webContents
          .executeJavaScript(generateQueueDetectorScript())
          .catch(() => undefined);
      }
      if (options.onAuthCheck) {
        void options.onAuthCheck(customSession, view.webContents).catch(() => false);
      }
    });

    view.webContents.on("did-navigate", (_event, url) => {
      if (this.state) {
        this.state.url = url;
      }
      void customSession.cookies.flushStore();
      if (options.onAuthCheck) {
        void options.onAuthCheck(customSession, view.webContents).catch(() => false);
      }
    });

    // Auto-Mute on window blur (GeForce-Infinity feature)
    this.windowBlurHandler = () => {
      if (!this.view || !this.state?.active || this.state.mode !== "game") return;
      const currentSettings = this.storage.getGeForceNowSettings();
      if (currentSettings.autoMuteOnBlur) {
        this.view.webContents.setAudioMuted(true);
        this.state.isMuted = true;
        this.broadcastState();
      }
    };

    this.windowFocusHandler = () => {
      if (!this.view || !this.state?.active || this.state.mode !== "game") return;
      const currentSettings = this.storage.getGeForceNowSettings();
      if (currentSettings.autoMuteOnBlur) {
        this.view.webContents.setAudioMuted(false);
        this.state.isMuted = false;
        this.broadcastState();
      }
    };

    this.windowResizeHandler = () => {
      if (this.state) {
        this.state.isFullscreen = mainWindow.isFullScreen();
        this.broadcastState();
      }
    };

    mainWindow.on("blur", this.windowBlurHandler);
    mainWindow.on("focus", this.windowFocusHandler);
    mainWindow.on("enter-full-screen", this.windowResizeHandler);
    mainWindow.on("leave-full-screen", this.windowResizeHandler);

    this.broadcastState();

    await view.webContents.loadURL(options.url).catch((err) => {
      logger.error(`[EmbeddedCloudPlayer] Failed loading ${options.url}`, err);
    });
  }
}
