import { isStaging } from "@main/constants";
import { db, levelKeys } from "@main/level";
import type { SocialWindowKind, UserPreferences } from "@types";
import { BrowserWindow, app, nativeTheme, shell } from "electron";
import { execFile } from "node:child_process";
import UserAgent from "user-agents";
import { logger } from "../logger";
import { addSteamGridDbCacheControl, isSteamGridDbArtworkRequest } from "../steam-grid-db-cache";
import { WindowManagerLayer2 } from "./wm-layer-2";
import type { CreateMainWindowOptions } from "./wm-shared";

export class WindowManagerLayer3 extends WindowManagerLayer2 {
  public static async createMainWindow(_options?: CreateMainWindowOptions) {
    if (this.mainWindow) return;

    nativeTheme.themeSource = "dark";

    const userPreferences = await db
      .get<string, UserPreferences | null>(levelKeys.userPreferences, {
        valueEncoding: "json",
      })
      .catch(() => null);

    const { isMaximized = false, ...configWithoutMaximized } =
      await this.loadScreenConfig();

    this.updateInitialConfig(this.fitToWorkArea(configWithoutMaximized));

    const mainWindow = new BrowserWindow({
      ...this.initialConfigInitializationMainWindow,
      ...this.getMainWindowFrameOptions(),
      webPreferences: this.getDecoratedWindowWebPreferences(),
    });
    this.mainWindowInstance = mainWindow;

    const emitMaximizeState = () => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send(
          "on-window-maximize-change",
          mainWindow.isMaximized()
        );
      }
    };
    mainWindow.on("maximize", emitMaximizeState);
    mainWindow.on("unmaximize", emitMaximizeState);

    mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
      (details, callback) => {
        if (
          !this.isArtworkRendererRequest(details.webContentsId) ||
          details.url.includes("chatwoot")
        ) {
          return callback(details);
        }

        const userAgent = new UserAgent();

        callback({
          requestHeaders: {
            ...details.requestHeaders,
            "user-agent": userAgent.toString(),
          },
        });
      }
    );

    mainWindow.webContents.session.webRequest.onHeadersReceived(
      (details, callback) => {
        const isArtworkRendererRequest = this.isArtworkRendererRequest(
          details.webContentsId
        );
        const responseHeaders =
          isArtworkRendererRequest && isSteamGridDbArtworkRequest(details)
            ? addSteamGridDbCacheControl(details.responseHeaders)
            : details.responseHeaders;

        if (
          !isArtworkRendererRequest ||
          details.url.includes("featurebase") ||
          details.url.includes("chatwoot")
        ) {
          return callback({ ...details, responseHeaders });
        }

        const headers = {
          "access-control-allow-origin": ["*"],
          "access-control-allow-methods": ["GET, POST, PUT, DELETE, OPTIONS"],
          "access-control-expose-headers": ["ETag"],
          "access-control-allow-headers": [
            "Content-Type, Authorization, X-Requested-With, If-None-Match",
          ],
        };
        if (details.method === "OPTIONS") {
          return callback({
            cancel: false,
            responseHeaders: {
              ...responseHeaders,
              ...headers,
            },
            statusLine: "HTTP/1.1 200 OK",
          });
        }

        return callback({
          responseHeaders: {
            ...responseHeaders,
            ...headers,
          },
        });
      }
    );

    const initialHash =
      (userPreferences?.bigPictureLaunchToLibraryPage ??
      userPreferences?.launchToLibraryPage)
        ? "big-picture/library"
        : "big-picture";

    this.loadMainWindowURL(initialHash);
    if (process.platform !== "darwin") {
      mainWindow.removeMenu();
    }

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith("http://") || url.startsWith("https://")) {
        void import("../browser/browser-tab-manager").then(
          ({ BrowserTabManager }) => BrowserTabManager.openTab(url)
        );
        return { action: "deny" };
      }
      return { action: "allow" };
    });

    void import("../browser/browser-tab-manager").then(
      ({ BrowserTabManager }) => BrowserTabManager.attachWindow(mainWindow)
    );

    mainWindow.on("focus", () => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send("on-main-window-focus-changed", true);
      }
    });

    mainWindow.on("blur", () => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send("on-main-window-focus-changed", false);
        if (process.platform === "darwin") {
          const url = mainWindow.webContents.getURL();
          const windows = BrowserWindow.getAllWindows().map((win) => ({
            id: win.id,
            title: win.getTitle(),
            visible: win.isVisible(),
            focused: win.isFocused(),
          }));
          execFile(
            "/usr/bin/osascript",
            [
              "-e",
              'tell application "System Events" to get {name, unix id} of first application process whose frontmost is true',
            ],
            { timeout: 800 },
            (_err, stdout) => {
              logger.warn("[WindowManager][blur-diag]", {
                url,
                frontmostMacApp: stdout?.trim() || "unknown",
                electronWindows: windows,
              });
            }
          );
        }
      }
    });

    mainWindow.once("ready-to-show", () => {
      if (process.platform === "darwin") {
        void import("../application-menu").then(({ setupApplicationMenu }) => {
          setupApplicationMenu();
        });
      }
      if (!app.isPackaged || isStaging)
        this.mainWindow?.webContents.openDevTools();
      if (isMaximized && !mainWindow.isDestroyed()) {
        mainWindow.maximize();
      }
      // Make this window visible before activating the app, so macOS has
      // a concrete target instead of restoring a previous foreground window.
      mainWindow.show();
      if (process.platform === "darwin") {
        app.focus({ steal: true });
      }
      mainWindow.moveTop();
      mainWindow.focus();
      this.notifyMainWindowShown(true);
    });

    mainWindow.on("close", () => {
      this.mainWindowInstance = null;

      // The native window can be destroyed as soon as this listener returns.
      mainWindow.setProgressBar(-1);

      const lastBounds = mainWindow.getBounds();
      const isMaximized = mainWindow.isMaximized() ?? false;
      const screenConfig = isMaximized
        ? {
            x: undefined,
            y: undefined,
            height:
              this.initialConfigInitializationMainWindow.height ??
              this.DEFAULT_WINDOW_HEIGHT,
            width:
              this.initialConfigInitializationMainWindow.width ??
              this.DEFAULT_WINDOW_WIDTH,
            isMaximized: true,
          }
        : { ...lastBounds, isMaximized };

      void Promise.all([
        this.saveScreenConfig(screenConfig),
        db.get<string, UserPreferences>(levelKeys.userPreferences, {
          valueEncoding: "json",
        }),
      ])
        .then(([, preferences]) => {
          if (preferences?.preferQuitInsteadOfHiding) app.quit();
        })
        .catch((error) => logger.error("Failed to save the main window state", error));
    });

    mainWindow.webContents.setWindowOpenHandler((handler) => {
      if (/^https?:\/\//i.test(handler.url)) {
        void import("../browser/browser-tab-manager").then(
          ({ BrowserTabManager }) => BrowserTabManager.openTab(handler.url)
        );
      } else {
        void shell.openExternal(handler.url);
      }
      return { action: "deny" };
    });

    void import("../browser/browser-tab-manager").then(
      ({ BrowserTabManager }) => BrowserTabManager.attachWindow(mainWindow)
    );
  }

  public static isBigPictureSender(sender: Electron.WebContents) {
    return (
      this.mainWindow !== null &&
      !this.mainWindow.isDestroyed() &&
      this.mainWindow.webContents === sender
    );
  }

  public static showDeferredSocialWindow(kind: SocialWindowKind) {
    const show = this.deferredSocialWindowShows.get(kind);
    if (!show) return;

    this.deferredSocialWindowShows.delete(kind);
    show();
  }
}
