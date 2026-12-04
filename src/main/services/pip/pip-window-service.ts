import { CerberusYouTubeAdBlocker } from "./youtube-adblock.js";
import {
  PIP_HEADER_HEIGHT,
  PIP_PARTITION,
  PipWindowServiceLayer1,
} from "./pip-window-service-parts/pip-window-service-layer-1";

export class PipWindowService extends PipWindowServiceLayer1 {
  private static syncViewBounds(): void {
    if (!this.pipWindow || this.pipWindow.isDestroyed() || !this.pipView) {
      return;
    }
    const [width, height] = this.pipWindow.getContentSize();
    this.pipView.setBounds({
      x: 0,
      y: PIP_HEADER_HEIGHT,
      width,
      height: Math.max(0, height - PIP_HEADER_HEIGHT),
    });
  }

  private static syncHeaderState(): void {
    if (!this.pipWindow || this.pipWindow.isDestroyed() || !this.pipView) {
      return;
    }
    const nav = this.pipView.webContents.navigationHistory;
    const canGoBack = nav ? nav.canGoBack() : this.pipView.webContents.canGoBack();
    const canGoForward = nav
      ? nav.canGoForward()
      : this.pipView.webContents.canGoForward();
    const payload = JSON.stringify({
      canGoBack,
      canGoForward,
      mode: this.currentMode,
    });
    void this.pipWindow.webContents
      .executeJavaScript(`window.__updatePipState && window.__updatePipState(${payload});`)
      .catch(() => {});
  }

  private static async handleHeaderAction(action: string): Promise<void> {
    if (!this.pipWindow || this.pipWindow.isDestroyed()) return;
    const view = this.pipView;

    if (action === "close") {
      this.pipWindow.close();
      return;
    }
    if (!view) return;

    if (action === "back") {
      if (view.webContents.canGoBack()) view.webContents.goBack();
      return;
    }
    if (action === "forward") {
      if (view.webContents.canGoForward()) view.webContents.goForward();
      return;
    }
    if (action === "reload") {
      view.webContents.reload();
      return;
    }
    if (action === "toggle-mode" && this.currentVideoId) {
      const nextMode = this.currentMode === "embed" ? "direct" : "embed";
      this.loadPipContent(view, this.currentVideoId, this.currentTitle, nextMode);
      this.syncHeaderState();
      return;
    }
    if (action === "open-lyrics" && this.currentVideoId) {
      const payload = {
        id: this.currentVideoId,
        title: this.currentTitle || "Vídeo",
      };
      this.close();
      try {
        const { WindowManager } = await import("../window-manager");
        if (
          WindowManager.mainWindow &&
          !WindowManager.mainWindow.isDestroyed()
        ) {
          if (WindowManager.mainWindow.isMinimized()) {
            WindowManager.mainWindow.restore();
          }
          WindowManager.mainWindow.show();
          WindowManager.mainWindow.focus();
        }
        WindowManager.sendToAppWindows("music:open-video-fullscreen", payload);
      } catch {
        // ignore window focus errors
      }
      return;
    }
    if (action === "open-external") {
      this.pauseVideo();
      const { shell } = (await import("electron")) as any;
      const currentUrl = view.webContents.getURL();
      const targetUrl =
        currentUrl && currentUrl.startsWith("http")
          ? currentUrl
          : this.buildDirectWatchUrl(this.currentVideoId);
      void shell.openExternal(targetUrl);
    }
  }

  private static injectWatchPlayerLayout(): void {
    if (!this.pipView) return;
    const wc = this.pipView.webContents;
    void wc
      .insertCSS(`
        html, body {
          overflow: hidden !important;
          background: #000 !important;
          width: 100% !important;
          height: 100% !important;
          margin: 0 !important;
          padding: 0 !important;
        }
        #masthead-container, ytd-masthead, #secondary, #below, #related,
        #comments, #chat, tp-yt-app-drawer, ytd-mini-guide-renderer,
        ytd-merch-shelf-renderer, ytd-engagement-panel-section-list-renderer,
        ytd-watch-next-secondary-results-renderer, .ytp-fullscreen-button,
        ytd-consent-bump-v2-lightbox, tp-yt-paper-dialog, ytd-popup-container,
        .ytp-pause-overlay, .ytp-ce-element {
          display: none !important;
        }
        #movie_player {
          position: fixed !important;
          inset: 0 !important;
          width: 100vw !important;
          height: 100vh !important;
          max-width: none !important;
          max-height: none !important;
          z-index: 99999 !important;
          background: #000 !important;
        }
        #movie_player .html5-video-container,
        #movie_player video.html5-main-video {
          width: 100% !important;
          height: 100% !important;
          left: 0 !important;
          top: 0 !important;
          object-fit: contain !important;
        }
      `)
      .catch(() => {});

    void wc
      .executeJavaScript(`
        (() => {
          const triggerResize = () => {
            window.dispatchEvent(new Event("resize"));
            const v = document.querySelector("video");
            if (v && v.paused && v.readyState >= 2) {
              v.play().catch(() => {});
            }
          };
          setTimeout(triggerResize, 200);
          setTimeout(triggerResize, 800);
          setTimeout(triggerResize, 1800);
        })();
      `)
      .catch(() => {});
  }

  private static detectEmbedBlockAndFallback(): void {
    if (!this.pipView || this.currentMode !== "embed" || !this.currentVideoId) {
      return;
    }
    const wc = this.pipView.webContents;
    const videoId = this.currentVideoId;

    void wc
      .executeJavaScript(`
        new Promise((resolve) => {
          const check = () => {
            const err = document.querySelector(".ytp-error, .ytp-error-content-wrap-reason");
            const text = (err && err.textContent ? err.textContent : "").toLowerCase();
            if (err && err.offsetParent !== null) {
              return true;
            }
            if (
              text.includes("age") ||
              text.includes("idade") ||
              text.includes("sign in") ||
              text.includes("fazer login") ||
              text.includes("unavailable") ||
              text.includes("indispon")
            ) {
              return true;
            }
            return false;
          };
          if (check()) return resolve(true);
          setTimeout(() => resolve(check()), 1600);
        });
      `)
      .then((blocked) => {
        if (
          blocked &&
          this.pipView &&
          this.currentMode === "embed" &&
          this.currentVideoId === videoId
        ) {
          this.loadPipContent(this.pipView, videoId, this.currentTitle, "direct");
          this.syncHeaderState();
        }
      })
      .catch(() => {});
  }

  public static async openVideo(
    youtubeId: string,
    title: string = "Cerberus PiP Walkthrough",
    startSec?: number
  ): Promise<void> {
    CerberusYouTubeAdBlocker.attachToSession();

    if (this.pipWindow && !this.pipWindow.isDestroyed() && this.pipView) {
      this.pipWindow.setTitle(title);
      this.loadPipContent(this.pipView, youtubeId, title, "direct", startSec);
      this.syncHeaderState();
      this.pipWindow.showInactive();
      return;
    }

    const { BrowserWindow, WebContentsView, screen } = (await import("electron")) as any;
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;
    const winWidth = 480;
    const winHeight = 304;
    const posX = Math.max(0, width - winWidth - 24);
    const posY = Math.max(0, height - winHeight - 24);

    const win = new BrowserWindow({
      width: winWidth,
      height: winHeight,
      minWidth: 320,
      minHeight: 214,
      x: posX,
      y: posY,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      fullscreenable: false,
      resizable: true,
      movable: true,
      backgroundColor: "#09090d",
      title,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: true,
      },
      show: false,
    });

    const view = new WebContentsView({
      webPreferences: {
        partition: PIP_PARTITION,
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: true,
        backgroundThrottling: false,
      },
    });

    this.pipWindow = win;
    this.pipView = view;

    win.contentView.addChildView(view);
    this.syncViewBounds();

    CerberusYouTubeAdBlocker.attachToSession(view.webContents.session);
    CerberusYouTubeAdBlocker.attachToWebContents(view.webContents);

    view.webContents.session.webRequest.onHeadersReceived(
      { urls: ["*://*.youtube.com/*", "*://*.youtube-nocookie.com/*"] },
      (details, callback) => {
        const responseHeaders = { ...details.responseHeaders };
        delete responseHeaders["x-frame-options"];
        delete responseHeaders["X-Frame-Options"];
        callback({ responseHeaders });
      }
    );

    view.webContents.setWindowOpenHandler(({ url }) => {
      if (url && (url.includes("accounts.google.com") || url.includes("youtube.com"))) {
        void view.webContents.loadURL(url);
      }
      return { action: "deny" };
    });

    let lastActionKey = "";
    let lastActionAt = 0;
    const dispatchHeaderAction = (action: string) => {
      const now = Date.now();
      if (action === lastActionKey && now - lastActionAt < 180) return;
      lastActionKey = action;
      lastActionAt = now;
      void this.handleHeaderAction(action);
    };

    win.webContents.on("console-message", (_event, _level, message) => {
      if (typeof message === "string" && message.startsWith("__PIP_ACTION__:")) {
        const action = message.slice("__PIP_ACTION__:".length).trim();
        if (action) dispatchHeaderAction(action);
      }
    });

    win.webContents.on("did-navigate-in-page", (_event, url) => {
      const match = /#pip-action:([a-z-]+):/.exec(url);
      if (match?.[1]) {
        dispatchHeaderAction(match[1]);
      }
    });

    view.webContents.on("console-message", (_event, _level, message) => {
      if (message === "__PIP_STALL_RECOVER__" && this.pipView && this.currentVideoId) {
        const nextMode = this.currentMode === "embed" ? "direct" : "direct";
        this.loadPipContent(this.pipView, this.currentVideoId, this.currentTitle, nextMode);
        this.syncHeaderState();
      }
    });

    win.on("resize", () => this.syncViewBounds());

    // Pause Music Player whenever PiP video starts playing audio
    const pauseMusicPlayer = () => {
      void import("../music/ytmusic-engine")
        .then(({ ytMusicEngine }) => {
          if (ytMusicEngine.getState().isPlaying) {
            return ytMusicEngine.control("pause");
          }
          return undefined;
        })
        .catch(() => {});
    };
    pauseMusicPlayer();
    view.webContents.on("media-started-playing", pauseMusicPlayer);

    const onNavigationUpdate = () => {
      this.syncHeaderState();
      const currentUrl = view.webContents.getURL();
      if (currentUrl.includes("youtube.com/watch")) {
        this.injectWatchPlayerLayout();
      }
    };
    view.webContents.on("dom-ready", () => {
      const currentUrl = view.webContents.getURL();
      if (currentUrl.includes("youtube.com/watch")) {
        this.injectWatchPlayerLayout();
      }
    });
    view.webContents.on("did-navigate", onNavigationUpdate);
    view.webContents.on("did-navigate-in-page", onNavigationUpdate);
    view.webContents.on("did-finish-load", () => {
      this.syncHeaderState();
      const currentUrl = view.webContents.getURL();
      if (currentUrl.includes("youtube.com/watch")) {
        this.injectWatchPlayerLayout();
      } else if (currentUrl.includes("youtube-nocookie.com/embed")) {
        this.detectEmbedBlockAndFallback();
      }
      void view.webContents
        .executeJavaScript(`
          (() => {
            if (window.__cerberusPipWatchdogInstalled) return;
            window.__cerberusPipWatchdogInstalled = true;
            let lastTime = -1;
            let stalledTicks = 0;
            let recovered = false;
            setInterval(() => {
              if (recovered) return;
              const err = document.querySelector(".ytp-error");
              if (err && err.offsetParent !== null) {
                recovered = true;
                console.debug("__PIP_STALL_RECOVER__");
                return;
              }
              const v = document.querySelector("video");
              if (!v) return;
              if (v.error) {
                recovered = true;
                console.debug("__PIP_STALL_RECOVER__");
                return;
              }
              if (!v.paused && !v.ended) {
                if (v.currentTime === lastTime && v.readyState < 3) {
                  stalledTicks += 1;
                  if (stalledTicks >= 4) {
                    recovered = true;
                    console.debug("__PIP_STALL_RECOVER__");
                  }
                } else {
                  stalledTicks = 0;
                  lastTime = v.currentTime;
                }
              }
            }, 2000);
          })();
        `)
        .catch(() => {});
    });

    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

    const shellHtml = this.buildPipShellHtml(title);
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(shellHtml)}`);

    this.loadPipContent(view, youtubeId, title, "direct", startSec);

    win.once("ready-to-show", () => {
      if (!win.isDestroyed()) {
        this.syncViewBounds();
        this.syncHeaderState();
        win.showInactive();
      }
    });

    const teardownView = () => {
      const targetView = this.pipView;
      if (targetView) {
        try {
          if (!targetView.webContents.isDestroyed()) {
            targetView.webContents.setAudioMuted(true);
            targetView.webContents.stop();
            void targetView.webContents
              .executeJavaScript(
                `document.querySelectorAll("video,audio").forEach((m) => { try { m.pause(); m.muted = true; m.src = ""; } catch {} });`
              )
              .catch(() => {});
            const wc = targetView.webContents as unknown as {
              close?: () => void;
              destroy?: () => void;
            };
            if (typeof wc.close === "function") wc.close();
            else if (typeof wc.destroy === "function") wc.destroy();
          }
        } catch {
          // ignore cleanup errors
        }
        try {
          if (this.pipWindow && !this.pipWindow.isDestroyed()) {
            this.pipWindow.contentView.removeChildView(targetView);
          }
        } catch {
          // ignore
        }
        this.pipView = null;
      }
    };

    win.on("close", () => {
      teardownView();
    });

    win.on("closed", () => {
      teardownView();
      this.pipWindow = null;
    });
  }

  public static pauseVideo(): void {
    const view = this.pipView;
    if (!view || view.webContents.isDestroyed()) return;
    void view.webContents
      .executeJavaScript(
        `document.querySelectorAll("video,audio").forEach((m) => { try { if (!m.paused) m.pause(); } catch {} });`
      )
      .catch(() => {});
  }

  public static close(): void {
    if (this.pipView && !this.pipView.webContents.isDestroyed()) {
      try {
        this.pipView.webContents.setAudioMuted(true);
        this.pipView.webContents.stop();
        const wc = this.pipView.webContents as unknown as {
          close?: () => void;
          destroy?: () => void;
        };
        if (typeof wc.close === "function") wc.close();
        else if (typeof wc.destroy === "function") wc.destroy();
      } catch {
        // ignore
      }
      this.pipView = null;
    }
    if (this.pipWindow && !this.pipWindow.isDestroyed()) {
      this.pipWindow.close();
      this.pipWindow = null;
    }
  }
}
