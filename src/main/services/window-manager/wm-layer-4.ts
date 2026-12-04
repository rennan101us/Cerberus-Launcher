import { isStaging } from "@main/constants";
import { db, levelKeys } from "@main/level";
import icon from "@resources/icon.png?asset";
import type { SocialWindowKind, SocialWindowsBounds } from "@types";
import { BrowserWindow, app, screen } from "electron";
import { logger } from "../logger";
import { resolveSocialWindowBounds } from "../social-window-bounds";
import { WindowManagerLayer3 } from "./wm-layer-3";
import { FRIENDS_WINDOW_SHOW_FALLBACK_MS, FRIENDS_WINDOW_MIN_SIZE } from "./wm-shared";

export class WindowManagerLayer4 extends WindowManagerLayer3 {
  protected static getSavedSocialWindowBounds(
    kind: SocialWindowKind,
    minimumSize: { width: number; height: number }
  ) {
    return (
      resolveSocialWindowBounds(
        this.socialWindowsBounds[kind],
        screen.getAllDisplays().map((display) => display.workArea),
        minimumSize
      ) ?? {}
    );
  }

  protected static captureSocialWindowBounds(
    kind: SocialWindowKind,
    window: Electron.BrowserWindow | null
  ) {
    if (!window || window.isDestroyed()) return;

    this.socialWindowsBounds = {
      ...this.socialWindowsBounds,
      [kind]: window.getNormalBounds(),
    };
  }

  protected static persistSocialWindowsBounds() {
    return db
      .put<
        string,
        SocialWindowsBounds
      >(levelKeys.socialWindowsBounds, this.socialWindowsBounds, { valueEncoding: "json" })
      .catch((error) => {
        logger.error("Failed to save the window position", error);
      });
  }

  protected static rememberSocialWindowBounds(
    kind: SocialWindowKind,
    window: Electron.BrowserWindow
  ) {
    if (window.isDestroyed()) return;

    this.captureSocialWindowBounds(kind, window);
    void this.persistSocialWindowsBounds();
  }

  public static openFriendsWindow({ deferShow = false } = {}): Promise<void> {
    if (this.friendsWindow) {
      this.showDeferredSocialWindow("friends");
      if (this.friendsWindow.isMinimized()) {
        this.friendsWindow.restore();
      }
      this.friendsWindow.focus();
      return Promise.resolve();
    }

    const friendsWindow = new BrowserWindow({
      width: 420,
      height: 780,
      ...this.getSavedSocialWindowBounds("friends", FRIENDS_WINDOW_MIN_SIZE),
      minWidth: FRIENDS_WINDOW_MIN_SIZE.width,
      minHeight: FRIENDS_WINDOW_MIN_SIZE.height,
      maximizable: false,
      backgroundColor: "#1c1c1c",
      frame: this.hasNativeWindowDecorations,
      icon,
      webPreferences: this.getDecoratedWindowWebPreferences(),
      show: false,
    });

    this.friendsWindow = friendsWindow;

    if (process.platform !== "darwin") {
      friendsWindow.removeMenu();
    }

    void this.loadWindowURL(friendsWindow, "friends-window");

    // Show only once the renderer has painted its friends list (cached data or
    // the skeleton), not on its first paint, so the window never opens on an
    // empty list. The fallback covers a renderer that never reports in.
    let isPainted = false;
    let isRendererReady = false;
    let isShowable = false;
    let isShown = false;
    let fallbackTimeout: NodeJS.Timeout | null = null;
    let resolveShowable: () => void = () => {};
    const showable = new Promise<void>((resolve) => {
      resolveShowable = resolve;
    });

    const show = () => {
      if (isShown || friendsWindow.isDestroyed()) return;
      isShown = true;

      friendsWindow.show();
      if (!app.isPackaged || isStaging) {
        friendsWindow.webContents.openDevTools({
          mode: "detach",
          activate: false,
        });
      }
    };

    const markShowable = () => {
      if (isShowable) return;
      isShowable = true;
      if (fallbackTimeout) clearTimeout(fallbackTimeout);

      if (deferShow) this.deferredSocialWindowShows.set("friends", show);
      else show();
      resolveShowable();
    };

    this.markFriendsWindowReady = () => {
      isRendererReady = true;
      if (isPainted) markShowable();
    };

    friendsWindow.once("ready-to-show", () => {
      isPainted = true;

      if (isRendererReady) {
        markShowable();
      } else {
        fallbackTimeout = setTimeout(
          markShowable,
          FRIENDS_WINDOW_SHOW_FALLBACK_MS
        );
      }
    });

    friendsWindow.on("focus", () => {
      this.lastFocusedSocialWindow = "friends";
    });

    friendsWindow.on("close", () => {
      this.rememberSocialWindowBounds("friends", friendsWindow);
    });

    friendsWindow.on("closed", () => {
      if (fallbackTimeout) clearTimeout(fallbackTimeout);
      resolveShowable();
      if (this.friendsWindow !== friendsWindow) return;

      this.friendsWindow = null;
      this.markFriendsWindowReady = null;
      this.deferredSocialWindowShows.delete("friends");
    });

    return showable;
  }

  public static handleFriendsWindowReady(sender: Electron.WebContents) {
    if (this.friendsWindow?.webContents !== sender) return;
    this.markFriendsWindowReady?.();
  }

  public static minimizeFriendsWindow() {
    if (this.friendsWindow && !this.friendsWindow.isDestroyed()) {
      this.friendsWindow.minimize();
    }
  }

  public static closeFriendsWindow() {
    if (this.friendsWindow && !this.friendsWindow.isDestroyed()) {
      this.friendsWindow.close();
    }
    this.friendsWindow = null;
    this.markFriendsWindowReady = null;
  }
}
