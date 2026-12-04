import { app, type BrowserWindow } from "electron";
import type { CerberusSoundwaveStatePayload } from "@types";
import { SoundwaveBubbleHelper } from "./soundwave-bubble-helper";
import { SoundwaveWindowServiceLayer4 } from "./soundwave-window-service-parts/soundwave-window-service-layer-4";
export * from "./soundwave-window-service-parts/soundwave-window-service-shared";

export class SoundwaveWindowService extends SoundwaveWindowServiceLayer4 {
  private static suppressedByMiniPlayer = false;

  public static focusGameButton(): BrowserWindow | null {
    const win = this.win;
    if (!win || win.isDestroyed() || !win.isVisible()) return null;
    app.focus({ steal: true });
    win.focus();
    void win.webContents.executeJavaScript('document.getElementById("swGame")?.focus()').catch(() => {});
    return win;
  }

  public static setSuppressedByMiniPlayer(suppressed: boolean): void {
    this.suppressedByMiniPlayer = suppressed;
    if (suppressed) {
      if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
        this.win.hide();
      }
      return;
    }
    if (
      this.currentMode !== "hidden" &&
      !this.isUserMinimized &&
      this.win &&
      !this.win.isDestroyed() &&
      !this.win.isVisible()
    ) {
      this.win.setAlwaysOnTop(true, "screen-saver", 1);
      this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      this.win.showInactive();
    }
  }

  public static async updateState(payload: CerberusSoundwaveStatePayload): Promise<void> {
    this.currentMode = payload.mode;
    if (payload.accentColor && payload.accentColor.trim()) {
      this.currentAccent = payload.accentColor.trim();
    } else if (!this.dbAccentLoaded) {
      this.dbAccentLoaded = true;
      await this.syncAccentFromDb();
    }

    if (payload.mode === "hidden") {
      this.isUserMinimized = false;
      this.hide();
      return;
    }

    await this.ensureWindow();
    if (!this.win || this.win.isDestroyed()) return;

    if (
      !this.suppressedByMiniPlayer &&
      !this.win.isVisible() &&
      !this.win.isMinimized() &&
      !this.isUserMinimized
    ) {
      await this.syncAccentFromDb();
      if (payload.accentColor && payload.accentColor.trim()) {
        this.currentAccent = payload.accentColor.trim();
      }
      this.win.setAlwaysOnTop(true, "screen-saver", 1);
      this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      this.win.showInactive();
    }

    if (typeof payload.avoidRightOffset === "number") {
      await this.applyDodgeRightOffset(payload.avoidRightOffset);
    }

    if (this.isReady) {
      let avatarsMap: Record<string, string> | undefined;
      if (!this.avatarSent) {
        avatarsMap = await this.getAvatarsMap();
        this.avatarSent = true;
      }
      const json = JSON.stringify({
        mode: this.currentMode,
        accentColor: this.currentAccent,
        level: payload.level ?? 0,
        avatars: avatarsMap,
      });
      void this.win.webContents
        .executeJavaScript(`window.__updateSoundwave && window.__updateSoundwave(${json});`)
        .catch(() => {});
    }

    if (payload.announcement) {
      void SoundwaveBubbleHelper.show(
        payload.announcement,
        this.win.getBounds(),
        this.currentAccent
      );
      const dur = Math.max(2500, payload.announcement.durationMs ?? 4500);
      if (this.isReady) {
        void this.win.webContents
          .executeJavaScript(
            `window.__onSoundwaveToast && window.__onSoundwaveToast(${dur});`
          )
          .catch(() => {});
      } else {
        this.pendingToastAttentionUntil = Math.max(
          this.pendingToastAttentionUntil,
          Date.now() + dur
        );
      }
    } else if (payload.announcement === null) {
      SoundwaveBubbleHelper.hide();
    }
  }

  public static close(): void {
    this.stopDragLoop();
    SoundwaveBubbleHelper.destroy();
    if (this.win && !this.win.isDestroyed()) {
      this.win.close();
      this.win = null;
      this.isReady = false;
      this.avatarSent = false;
    }
  }
}
