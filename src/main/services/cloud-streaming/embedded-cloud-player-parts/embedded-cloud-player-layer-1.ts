import { WebContentsView } from "electron";
import { logger } from "@main/services/logger";
import { gamesSublevel } from "@main/level";
import { PowerSaveBlockerManager } from "@main/services/power-save-blocker";
import { WindowManager } from "@main/services/window-manager";
import { StoreAccountStorage } from "@main/services/stores/store-account-storage";
import { MacOsAwdlGuard } from "../macos-awdl-guard";
import type { EmbeddedCloudSessionState, Game, GameShop } from "@types";
import type { EmbeddedBounds } from "./embedded-cloud-player-shared";

export class EmbeddedCloudPlayerImplLayer1 {
  protected readonly storage = new StoreAccountStorage();

  protected view: WebContentsView | null = null;

  protected state: EmbeddedCloudSessionState | null = null;

  protected lastBounds: EmbeddedBounds = { x: 0, y: 80, width: 1200, height: 720 };

  protected activeSession: Electron.Session | null = null;

  protected onClosedCallback: (() => void) | null = null;

  protected windowBlurHandler: (() => void) | null = null;

  protected windowFocusHandler: (() => void) | null = null;

  protected windowResizeHandler: (() => void) | null = null;

  protected inactivityNotifiedAt = 0;

  public getState(): EmbeddedCloudSessionState | null {
    return this.state ? { ...this.state } : null;
  }

  public isGameRunning(gameKey: string): boolean {
    return Boolean(
      this.state?.active &&
        this.state.mode === "game" &&
        this.state.gameKey === gameKey
    );
  }

  public getActiveGameSession(): {
    gameKey: string;
    shop: GameShop;
    objectId: string;
    title: string;
    startedAt: number;
  } | null {
    if (!this.state?.active || this.state.mode !== "game" || !this.state.gameKey) {
      return null;
    }
    return {
      gameKey: this.state.gameKey,
      shop: this.state.shop,
      objectId: this.state.objectId || "",
      title: this.state.title,
      startedAt: this.state.startedAt,
    };
  }

  protected broadcastState(): void {
    WindowManager.sendToAppWindows(
      "on-embedded-cloud-session-changed",
      this.getState()
    );
  }

  public setVisible(visible: boolean): void {
    if (!this.view || !this.state) return;
    this.state.visible = visible;
    this.view.setVisible(visible);
    if (visible) {
      this.view.setBounds(this.lastBounds);
      this.view.webContents.focus();
    }
    this.broadcastState();
  }

  public async closeSession(): Promise<void> {
    const currentState = this.state;
    const currentView = this.view;
    const currentSession = this.activeSession;
    const onClosed = this.onClosedCallback;

    this.state = null;
    this.view = null;
    this.activeSession = null;
    this.onClosedCallback = null;

    const mainWindow = WindowManager.mainWindow;
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (this.windowBlurHandler) mainWindow.removeListener("blur", this.windowBlurHandler);
      if (this.windowFocusHandler) mainWindow.removeListener("focus", this.windowFocusHandler);
      if (this.windowResizeHandler) {
        mainWindow.removeListener("enter-full-screen", this.windowResizeHandler);
        mainWindow.removeListener("leave-full-screen", this.windowResizeHandler);
      }
      if (currentView) {
        try {
          mainWindow.contentView.removeChildView(currentView);
        } catch {
          // ignore if already detached
        }
      }
    }
    this.windowBlurHandler = null;
    this.windowFocusHandler = null;
    this.windowResizeHandler = null;

    if (currentSession) {
      await currentSession.cookies.flushStore().catch(() => {});
    }

    if (currentView) {
      try {
        currentView.webContents.close();
      } catch {
        // ignore
      }
    }

    if (currentState?.awdlDisabled) {
      await MacOsAwdlGuard.release();
    }

    if (currentState?.mode === "game" && currentState.gameKey) {
      PowerSaveBlockerManager.markGameClosed(currentState.gameKey);
      WindowManager.sendToAppWindows("on-games-running");
      WindowManager.sendToAppWindows("on-cloud-queue-update", {
        active: false,
        gameKey: currentState.gameKey,
      });

      const elapsedMs = Math.round(performance.now() - currentState.startedAt);
      try {
        const stored = await gamesSublevel.get(currentState.gameKey).catch(() => null);
        if (stored) {
          const updated: Game = {
            ...stored,
            playTimeInMilliseconds: (stored.playTimeInMilliseconds ?? 0) + elapsedMs,
            lastTimePlayed: new Date(),
          };
          await gamesSublevel.put(currentState.gameKey, updated);
          WindowManager.sendToAppWindows("on-library-updated");
        }
      } catch (err) {
        logger.error("[EmbeddedCloudPlayer] Failed saving session playtime", err);
      }
    }

    this.broadcastState();
    onClosed?.();
  }
}
