import { is } from "@electron-toolkit/utils";
import { db, levelKeys } from "@main/level";
import icon from "@resources/icon.png?asset";
import iconDark from "@resources/icon-dark.png?asset";
import iconLight from "@resources/icon-light.png?asset";
import { MAIN_WINDOW_TITLE_BAR_HEIGHT, NATIVE_WINDOW_DECORATIONS_ARGUMENT } from "@shared";
import type { ChatWindowState, PendingChatFriend, ScreenState, SocialWindowKind, SocialWindowsBounds, UserPreferences } from "@types";
import { BrowserWindow, app, nativeImage, nativeTheme } from "electron";
import path from "node:path";
import { logger } from "../logger";
import { notifyPreparationDownloadsChanged } from "../agent/tasks/download-change";
import { isLinuxWayland, EMPTY_CHAT_WINDOW_STATE } from "./wm-shared";

export class WindowManagerLayer1 {
  protected static mainWindowInstance: Electron.BrowserWindow | null = null;

  protected static gameLauncherWindowInstance: Electron.BrowserWindow | null =
    null;

  protected static friendsWindow: Electron.BrowserWindow | null = null;

  protected static markFriendsWindowReady: (() => void) | null = null;

  protected static chatWindow: Electron.BrowserWindow | null = null;

  protected static pendingChatFriends: PendingChatFriend[] = [];

  protected static chatWindowState: ChatWindowState = EMPTY_CHAT_WINDOW_STATE;

  protected static mainWindowShownResult: boolean | null = null;

  protected static mainWindowShownListeners: Array<(shown: boolean) => void> = [];

  protected static socialWindowsBounds: SocialWindowsBounds = {};

  protected static lastFocusedSocialWindow: SocialWindowKind | null = null;

  protected static readonly deferredSocialWindowShows = new Map<
    SocialWindowKind,
    () => void
  >();

  protected static authWindow: Electron.BrowserWindow | null = null;

  protected static retroAchievementsConnectionWindow: Electron.BrowserWindow | null =
    null;

  protected static dynamicIconListenerRegistered = false;

  protected static readonly editorWindows: Map<string, BrowserWindow> = new Map();

  protected static readonly DEFAULT_WINDOW_WIDTH = 1200;

  protected static readonly DEFAULT_WINDOW_HEIGHT = 860;

  protected static readonly MIN_WINDOW_WIDTH = 1024;

  protected static readonly MIN_WINDOW_HEIGHT = 600;

  protected static initialConfigInitializationMainWindow: Electron.BrowserWindowConstructorOptions =
    {
      width: this.DEFAULT_WINDOW_WIDTH,
      height: this.DEFAULT_WINDOW_HEIGHT,
      minWidth: this.MIN_WINDOW_WIDTH,
      minHeight: this.MIN_WINDOW_HEIGHT,
      icon,
      // Centers the traffic lights in the title bar.
      trafficLightPosition: { x: 16, y: 13 },
      show: false,
    };

  protected static hasNativeWindowDecorations = false;

  protected static chatStandardBounds: { width: number; height: number } | null = null;

  protected static readonly GAME_LAUNCHER_WINDOW_WIDTH = 550;

  protected static readonly GAME_LAUNCHER_WINDOW_HEIGHT = 320;

  public static getAppIconPath(): string {
    if (process.platform === "darwin") {
      return iconDark;
    }
    return nativeTheme.shouldUseDarkColors ? iconDark : (iconLight || iconDark);
  }

  public static syncDynamicAppIcon(): void {
    if (process.platform === "darwin") {
      try {
        app.dock?.setIcon(nativeImage.createFromPath(this.getAppIconPath()));
      } catch (err) {
        logger.warn("[WindowManager] Failed to update dock icon", err);
      }
    } else {
      const activeIcon = this.getAppIconPath();
      const windows = [
        this.mainWindowInstance,
        this.friendsWindow,
        this.chatWindow,
        this.gameLauncherWindowInstance,
      ];
      for (const win of windows) {
        if (win && !win.isDestroyed()) {
          win.setIcon(activeIcon);
        }
      }
    }

    if (!this.dynamicIconListenerRegistered) {
      this.dynamicIconListenerRegistered = true;
      nativeTheme.on("updated", () => {
        this.syncDynamicAppIcon();
      });
    }
  }

  public static get mainWindow(): Electron.BrowserWindow | null {
    return this.mainWindowInstance;
  }

  protected static isArtworkRendererRequest(
    webContentsId: number | undefined
  ): boolean {
    return [this.mainWindow].some(
      (window) =>
        window != null &&
        !window.isDestroyed() &&
        window.webContents.id === webContentsId
    );
  }

  public static get bigPictureWindow(): Electron.BrowserWindow | null {
    return this.mainWindow && !this.mainWindow.isDestroyed()
      ? this.mainWindow
      : null;
  }

  public static get gameLauncherWindow(): Electron.BrowserWindow | null {
    return this.gameLauncherWindowInstance;
  }

  public static clearMainWindow(): void {
    this.mainWindowInstance = null;
  }

  public static async loadWindowDecorationsPreference() {
    if (process.platform !== "linux") return;

    const userPreferences = await db
      .get<string, UserPreferences | null>(levelKeys.userPreferences, {
        valueEncoding: "json",
      })
      .catch(() => null);

    this.hasNativeWindowDecorations = Boolean(
      userPreferences?.useNativeWindowDecorations
    );
  }

  protected static getMainWindowFrameOptions(): Electron.BrowserWindowConstructorOptions {
    if (process.platform !== "linux") {
      return {
        backgroundColor: "#1c1c1c",
        titleBarStyle: "hidden",
        titleBarOverlay: {
          symbolColor: "#DADBE1",
          color: "#00000000",
          height: MAIN_WINDOW_TITLE_BAR_HEIGHT,
        },
      };
    }

    if (this.hasNativeWindowDecorations) {
      return { frame: true, backgroundColor: "#1c1c1c" };
    }

    return {
      frame: false,
      ...(isLinuxWayland
        ? { transparent: true, backgroundColor: "#00000000" }
        : { backgroundColor: "#1c1c1c" }),
    };
  }

  protected static getDecoratedWindowWebPreferences(): Electron.WebPreferences {
    return {
      preload: path.join(__dirname, "../preload/index.mjs"),
      sandbox: false,
      additionalArguments: this.hasNativeWindowDecorations
        ? [NATIVE_WINDOW_DECORATIONS_ARGUMENT]
        : [],
    };
  }

  protected static formatVersionNumber(version: string) {
    return version.replaceAll(".", "-");
  }

  public static async loadWindowURL(window: BrowserWindow, hash: string = "") {
    // HMR for renderer base on electron-vite cli.
    // Load the remote URL for development or the local html file for production.
    if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
      window.loadURL(`${process.env["ELECTRON_RENDERER_URL"]}#/${hash}`);
    } else if (import.meta.env.MAIN_VITE_LAUNCHER_SUBDOMAIN) {
      // Try to load from remote URL in production
      try {
        await window.loadURL(
          `https://release-v${this.formatVersionNumber(app.getVersion())}.${import.meta.env.MAIN_VITE_LAUNCHER_SUBDOMAIN}#/${hash}`
        );
      } catch (error) {
        // Fall back to local file if remote URL fails
        logger.error(
          "Failed to load from MAIN_VITE_LAUNCHER_SUBDOMAIN, falling back to local file:",
          error
        );
        window.loadFile(path.join(__dirname, "../renderer/index.html"), {
          hash,
        });
      }
    } else {
      window.loadFile(path.join(__dirname, "../renderer/index.html"), {
        hash,
      });
    }
  }

  protected static async loadMainWindowURL(hash: string = "") {
    if (this.mainWindow) {
      await this.loadWindowURL(this.mainWindow, hash);
    }
  }

  public static get appWindows() {
    return [this.mainWindow];
  }

  public static sendToAppWindows(channel: string, ...args: unknown[]) {
    const windows = [
      this.mainWindow,
      this.friendsWindow,
      this.chatWindow,
    ];

    for (const window of windows) {
      if (!window || window.isDestroyed() || window.webContents.isDestroyed()) {
        continue;
      }
      try {
        window.webContents.send(channel, ...args);
      } catch (error) {
        logger.warn(`[WindowManager] Failed to send IPC "${channel}"`, error);
      }
    }
  }

  public static sendDownloadsUpdated() {
    this.sendToAppWindows("on-downloads-updated");
    notifyPreparationDownloadsChanged();
  }

  protected static async saveScreenConfig(configScreenWhenClosed: ScreenState) {
    await db.put(levelKeys.screenState, configScreenWhenClosed, {
      valueEncoding: "json",
    });
  }

  protected static async loadScreenConfig() {
    const data = await db.get<string, ScreenState | undefined>(
      levelKeys.screenState,
      {
        valueEncoding: "json",
      }
    );
    return (
      data ?? {
        isMaximized: false,
        height: this.DEFAULT_WINDOW_HEIGHT,
        width: this.DEFAULT_WINDOW_WIDTH,
      }
    );
  }
}
