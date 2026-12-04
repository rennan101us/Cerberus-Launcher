import { isStaging } from "@main/constants";
import icon from "@resources/icon.png?asset";
import { BrowserWindow, app, screen } from "electron";
import path from "node:path";
import { WindowManagerLayer6 } from "./wm-layer-6";

export class WindowManagerLayer7 extends WindowManagerLayer6 {
  public static closeEditorWindow(themeId?: string) {
    if (themeId) {
      const editorWindow = this.editorWindows.get(themeId);
      if (editorWindow) {
        editorWindow.close();
      }
    } else {
      this.editorWindows.forEach((editorWindow) => {
        editorWindow.close();
      });
    }
  }

  public static async createGameLauncherWindow(shop: string, objectId: string) {
    if (this.gameLauncherWindow) {
      this.gameLauncherWindow.close();
      this.gameLauncherWindowInstance = null;
    }

    const display =
      this.mainWindow && !this.mainWindow.isDestroyed()
        ? screen.getDisplayMatching(this.mainWindow.getBounds())
        : screen.getPrimaryDisplay();
    const {
      x: displayX,
      y: displayY,
      width: displayWidth,
      height: displayHeight,
    } = display.bounds;

    const x = Math.round(
      displayX + (displayWidth - this.GAME_LAUNCHER_WINDOW_WIDTH) / 2
    );
    const y = Math.round(
      displayY + (displayHeight - this.GAME_LAUNCHER_WINDOW_HEIGHT) / 2
    );

    const gameLauncherWindow = new BrowserWindow({
      width: this.GAME_LAUNCHER_WINDOW_WIDTH,
      height: this.GAME_LAUNCHER_WINDOW_HEIGHT,
      x,
      y,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      frame: false,
      backgroundColor: "#1c1c1c",
      icon,
      skipTaskbar: false,
      webPreferences: {
        preload: path.join(__dirname, "../preload/index.mjs"),
        sandbox: false,
      },
      show: false,
    });
    this.gameLauncherWindowInstance = gameLauncherWindow;

    if (process.platform === "darwin") {
      gameLauncherWindow.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
      });
      gameLauncherWindow.setAlwaysOnTop(true, "floating");
    } else {
      gameLauncherWindow.removeMenu();
    }

    this.loadWindowURL(
      gameLauncherWindow,
      `game-launcher?shop=${shop}&objectId=${objectId}`
    );

    gameLauncherWindow.on("closed", () => {
      this.gameLauncherWindowInstance = null;
    });

    if (!app.isPackaged || isStaging) {
      gameLauncherWindow.webContents.openDevTools();
    }
  }

  public static showGameLauncherWindow() {
    if (this.gameLauncherWindow && !this.gameLauncherWindow.isDestroyed()) {
      this.gameLauncherWindow.show();
      this.gameLauncherWindow.focus();
    }
  }

  public static closeGameLauncherWindow() {
    if (this.gameLauncherWindow) {
      this.gameLauncherWindow.close();
      this.gameLauncherWindowInstance = null;
    }
  }

  public static openMainWindow() {
    if (this.mainWindow) {
      this.mainWindow.show();
      if (this.mainWindow.isMinimized()) {
        this.mainWindow.restore();
      }
      this.mainWindow.focus();
    } else {
      this.createMainWindow();
    }
  }

  public static redirect(hash: string) {
    if (!this.mainWindow) this.createMainWindow();
    const normalized = hash.startsWith("big-picture")
      ? hash
      : `big-picture/${hash.replace(/^\/+/, "")}`;
    this.loadMainWindowURL(normalized);

    if (this.mainWindow?.isMinimized()) this.mainWindow.restore();
    this.mainWindow?.focus();
  }

  public static redirectToMainWindow(hash: string) {
    this.redirect(hash);
    this.openMainWindow();
  }

  public static redirectToGameWindow(hash: string) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(
        "on-navigate",
        `/big-picture/${hash.replace(/^\/+/, "")}`
      );
      this.mainWindow.show();
      this.mainWindow.focus();
      return;
    }

    this.redirectToMainWindow(hash);
  }
}
