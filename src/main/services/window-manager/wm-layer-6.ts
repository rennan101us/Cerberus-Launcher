import { isStaging } from "@main/constants";
import icon from "@resources/icon.png?asset";
import type { AchievementCustomNotificationPosition, AchievementNotificationInfo } from "@types";
import { BrowserWindow, app } from "electron";
import { getRetroAchievementsConnectionWindowLayout } from "../retroachievements-connection-window-layout";
import { WindowManagerLayer5 } from "./wm-layer-5";
import { EMPTY_CHAT_WINDOW_STATE, CHAT_WINDOW_MIN_SIZE } from "./wm-shared";

export class WindowManagerLayer6 extends WindowManagerLayer5 {
  public static isMainWindowFocused() {
    const mainWindow = this.mainWindow;
    return Boolean(
      mainWindow &&
        !mainWindow.isDestroyed() &&
        mainWindow.isVisible() &&
        !mainWindow.isMinimized() &&
        mainWindow.isFocused()
    );
  }

  public static isChatWindowOpen() {
    const chatWindow = this.chatWindow;
    return Boolean(
      chatWindow &&
        !chatWindow.isDestroyed() &&
        chatWindow.isVisible() &&
        !chatWindow.isMinimized()
    );
  }

  public static setChatWindowFloatingMode(enabled: boolean) {
    const win = this.chatWindow;
    if (!win || win.isDestroyed()) return;

    try {
      if (enabled) {
        const bounds = win.getBounds();
        if (bounds.width >= 480) {
          this.chatStandardBounds = { width: bounds.width, height: bounds.height };
        }
        win.setMinimumSize(280, 200);
        win.setSize(400, 310);
        win.setBackgroundColor("#00000000");
        win.setHasShadow(false);
        win.setAlwaysOnTop(true, "screen-saver", 1);
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      } else {
        win.setAlwaysOnTop(false);
        win.setVisibleOnAllWorkspaces(false);
        win.setHasShadow(true);
        win.setMinimumSize(CHAT_WINDOW_MIN_SIZE.width, CHAT_WINDOW_MIN_SIZE.height);
        const target = this.chatStandardBounds || { width: 560, height: 560 };
        win.setSize(target.width, target.height);
      }
    } catch {}
  }

  public static isChatConversationVisible(friendId: string) {
    return (
      this.isChatWindowFocused() &&
      this.chatWindowState.activeFriendId === friendId
    );
  }

  public static isChatConversationOpenInFocusedWindow(friendId: string) {
    return (
      this.isChatWindowFocused() &&
      this.chatWindowState.openFriendIds.includes(friendId)
    );
  }

  public static sendToFirstLoadedWindow(channel: string, ...args: unknown[]) {
    const window = [this.chatWindow, this.mainWindow].find(
      (candidate) =>
        candidate &&
        !candidate.isDestroyed() &&
        !candidate.webContents.isLoading()
    );

    window?.webContents.send(channel, ...args);
    return Boolean(window);
  }

  public static sendToChatWindow(channel: string, ...args: unknown[]) {
    if (this.chatWindow && !this.chatWindow.isDestroyed()) {
      this.chatWindow.webContents.send(channel, ...args);
    }
  }

  public static consumePendingChatFriends() {
    const friends = this.pendingChatFriends;
    this.pendingChatFriends = [];
    return friends;
  }

  public static minimizeChatWindow() {
    if (this.chatWindow && !this.chatWindow.isDestroyed()) {
      this.chatWindow.minimize();
    }
  }

  public static closeChatWindow() {
    if (this.chatWindow && !this.chatWindow.isDestroyed()) {
      this.chatWindow.close();
    }
    this.chatWindow = null;
    this.pendingChatFriends = [];
    this.chatWindowState = EMPTY_CHAT_WINDOW_STATE;
  }

  public static minimizeMainWindow() {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.minimize();
    }
  }

  public static toggleMaximizeMainWindow() {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
    if (this.mainWindow.isMaximized()) {
      this.mainWindow.unmaximize();
    } else {
      this.mainWindow.maximize();
    }
  }

  public static closeMainWindow() {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.close();
    }
  }

  public static isMainWindowMaximized() {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return false;
    return this.mainWindow.isMaximized();
  }

  protected static focusMainWindow() {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      if (this.mainWindow.isMinimized()) this.mainWindow.restore();
      this.mainWindow.show();
      this.mainWindow.focus();
    } else {
      this.createMainWindow();
    }
  }

  public static focusMainWindowAndNavigate(path: string) {
    this.focusMainWindow();
    const normalized = path.startsWith("/big-picture")
      ? path
      : `/big-picture${path === "/" ? "" : path.startsWith("/") ? path : `/${path}`}`;
    this.mainWindow?.webContents.send("on-navigate", normalized);
  }

  public static openAddFriendModalInMainWindow() {
    this.focusMainWindow();
    this.mainWindow?.webContents.send("on-navigate", "/big-picture/friends");
  }

  public static minimizeAuthWindow() {
    if (this.authWindow && !this.authWindow.isDestroyed()) {
      this.authWindow.minimize();
    }
  }

  public static closeAuthWindow() {
    if (this.authWindow && !this.authWindow.isDestroyed()) {
      this.authWindow.close();
    }
  }

  public static openRetroAchievementsConnectionWindow() {
    const existingWindow = this.retroAchievementsConnectionWindow;
    if (existingWindow && !existingWindow.isDestroyed()) {
      if (existingWindow.isMinimized()) existingWindow.restore();
      existingWindow.focus();
      return;
    }

    const parentWindow = this.mainWindow;
    if (!parentWindow || parentWindow.isDestroyed()) return;

    const layout = getRetroAchievementsConnectionWindowLayout(
      process.platform,
      this.hasNativeWindowDecorations
    );
    const connectionWindow = new BrowserWindow({
      width: layout.width,
      height: layout.height,
      title: "Cerberus",
      backgroundColor: "#1c1c1c",
      parent: parentWindow,
      modal: true,
      show: false,
      maximizable: false,
      resizable: false,
      minimizable: layout.minimizable,
      frame: layout.frame,
      icon,
      webPreferences: this.getDecoratedWindowWebPreferences(),
    });

    this.retroAchievementsConnectionWindow = connectionWindow;
    if (process.platform !== "darwin") {
      connectionWindow.removeMenu();
    }
    void this.loadWindowURL(connectionWindow, "retroachievements-connection");

    connectionWindow.once("ready-to-show", () => {
      connectionWindow.show();
      if (!app.isPackaged || isStaging) {
        connectionWindow.webContents.openDevTools();
      }
    });

    connectionWindow.once("closed", () => {
      this.retroAchievementsConnectionWindow = null;
      if (!parentWindow.isDestroyed()) parentWindow.focus();
    });
  }

  public static minimizeRetroAchievementsConnectionWindow() {
    const connectionWindow = this.retroAchievementsConnectionWindow;
    if (connectionWindow && !connectionWindow.isDestroyed()) {
      connectionWindow.minimize();
    }
  }

  public static closeRetroAchievementsConnectionWindow() {
    const connectionWindow = this.retroAchievementsConnectionWindow;
    if (connectionWindow && !connectionWindow.isDestroyed()) {
      connectionWindow.close();
    }
  }

  public static completeRetroAchievementsConnectionWindow() {
    this.sendToAppWindows("on-retroachievements-connected");
    this.closeRetroAchievementsConnectionWindow();
  }

  public static sendAchievementToFocusedWindow(
    position: AchievementCustomNotificationPosition,
    achievements: AchievementNotificationInfo[]
  ): boolean {
    const candidates = [this.mainWindow];

    for (const window of candidates) {
      if (window && !window.isDestroyed() && window.isFocused()) {
        window.webContents.send(
          "on-achievement-unlocked-in-app",
          position,
          achievements
        );
        return true;
      }
    }

    return false;
  }

  public static openEditorWindow(_themeId: string) {
    // Theme editor removed in Big Picture-only mode
  }
}
