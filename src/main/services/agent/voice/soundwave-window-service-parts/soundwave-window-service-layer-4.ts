import { SoundwaveBubbleHelper } from "../soundwave-bubble-helper";
import { loadSoundwaveAudioPack } from "../soundwave-audio-assets";
import { SoundwaveWindowServiceLayer3 } from "./soundwave-window-service-layer-3";
import { BASE_WIN_WIDTH, BASE_WIN_HEIGHT } from "./soundwave-window-service-shared";

export class SoundwaveWindowServiceLayer4 extends SoundwaveWindowServiceLayer3 {
  protected static async ensureWindow(): Promise<void> {
    if (this.win && !this.win.isDestroyed()) return;

    try {
      const { BrowserWindow, screen } = await import("electron");
      const persisted = await this.loadPersistedBounds();
      if (persisted) {
        this.currentScale = persisted.scale;
      }
      const primaryDisplay = screen.getPrimaryDisplay();
      const targetDisplay = persisted
        ? screen.getDisplayMatching({
            x: persisted.x,
            y: persisted.y,
            width: persisted.width,
            height: persisted.height,
          })
        : primaryDisplay;
      const { x: areaX, y: areaY, width, height } = targetDisplay.workArea;
      const winWidth = Math.round(
        persisted?.width ?? BASE_WIN_WIDTH * this.currentScale
      );
      const winHeight = Math.round(
        persisted?.height ?? BASE_WIN_HEIGHT * this.currentScale
      );
      const defaultPosX = Math.max(areaX + 24, areaX + width - winWidth - 28);
      const defaultPosY = Math.max(areaY + 24, areaY + height - winHeight - 28);
      const posX = persisted
        ? Math.max(areaX, Math.min(areaX + width - winWidth, persisted.x))
        : defaultPosX;
      const posY = persisted
        ? Math.max(areaY, Math.min(areaY + height - winHeight, persisted.y))
        : defaultPosY;

      this.isReady = false;
      this.avatarSent = false;
      const win = new BrowserWindow({
        width: winWidth,
        height: winHeight,
        minWidth: 96,
        minHeight: 40,
        maxWidth: 420,
        maxHeight: 175,
        x: posX,
        y: posY,
        frame: false,
        transparent: true,
        backgroundColor: "#00000000",
        hasShadow: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        fullscreenable: false,
        resizable: true,
        movable: true,
        focusable: true,
        minimizable: true,
        title: "Cerberus Soundwave",
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
        },
        show: false,
      });

      this.win = win;
      win.setAspectRatio(BASE_WIN_WIDTH / BASE_WIN_HEIGHT);
      win.setAlwaysOnTop(true, "screen-saver", 1);
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

      win.on("page-title-updated", (event, title) => {
        event.preventDefault();
        if (!this.win || this.win.isDestroyed()) return;
        if (title.startsWith("__SW_TOGGLE_GAME__:")) {
          void import("../../../music/mini-player-controller")
            .then(({ toggleGameForeground }) => toggleGameForeground());
          return;
        }
        if (title.startsWith("__SW_TOGGLE_NOTIFS__:")) {
          void SoundwaveBubbleHelper.toggleNotifications(
            this.win.getBounds(),
            this.currentAccent
          );
          return;
        }
        if (title.startsWith("__SW_DRAG_START__:")) {
          this.stopDragLoop();
          const b = this.win.getBounds();
          this.dragOriginBounds = { ...b };
          this.dragOriginMouse = screen.getCursorScreenPoint();
          this.savedXBeforeDodge = null;
          this.dragPollTimer = setInterval(() => {
            if (
              !this.win ||
              this.win.isDestroyed() ||
              !this.dragOriginBounds ||
              !this.dragOriginMouse
            ) {
              this.stopDragLoop();
              return;
            }
            const cursor = screen.getCursorScreenPoint();
            const rawX =
              this.dragOriginBounds.x + (cursor.x - this.dragOriginMouse.x);
            const rawY =
              this.dragOriginBounds.y + (cursor.y - this.dragOriginMouse.y);
            const disp =
              screen.getDisplayNearestPoint({
                x: Math.round(rawX + this.dragOriginBounds.width / 2),
                y: Math.round(rawY + this.dragOriginBounds.height / 2),
              }) ?? screen.getPrimaryDisplay();
            const area = disp.workArea;
            const nx = Math.max(
              area.x,
              Math.min(
                area.x + area.width - this.dragOriginBounds.width,
                Math.round(rawX)
              )
            );
            const ny = Math.max(
              area.y,
              Math.min(
                area.y + area.height - this.dragOriginBounds.height,
                Math.round(rawY)
              )
            );
            this.win.setPosition(nx, ny);
          }, 16);
          return;
        }
        if (title.startsWith("__SW_DRAG_END__:")) {
          this.stopDragLoop();
          const b = this.win.getBounds();
          void this.clampPositionToWorkArea(b.x, b.y, b.width, b.height).then(
            (clamped) => {
              if (!this.win || this.win.isDestroyed()) return;
              if (clamped.x !== b.x || clamped.y !== b.y) {
                this.win.setPosition(clamped.x, clamped.y);
              }
              this.schedulePersistBounds();
              void SoundwaveBubbleHelper.reposition(this.win.getBounds());
            }
          );
        }
      });
      win.webContents.on("context-menu", () => {
        void this.showContextMenu();
      });
      win.on("system-context-menu" as any, (event: any) => {
        event?.preventDefault?.();
        void this.showContextMenu();
      });
      win.on("restore", () => {
        this.isUserMinimized = false;
      });
      const updateFacingFromBounds = () => {
        if (!this.win || this.win.isDestroyed() || !this.isReady) return;
        try {
          if (!this.isProgrammaticMove) {
            this.savedXBeforeDodge = null;
            this.schedulePersistBounds();
          }
          const bounds = this.win.getBounds();
          const disp = screen.getDisplayMatching(bounds);
          const center = bounds.x + bounds.width / 2;
          const dispCenter = disp.workArea.x + disp.workArea.width / 2;
          const shouldFaceRight = center < dispCenter;
          void this.win.webContents
            .executeJavaScript(`window.__setAvatarFacing && window.__setAvatarFacing(${shouldFaceRight ? "true" : "false"});`)
            .catch(() => {});
          void SoundwaveBubbleHelper.reposition(bounds);
        } catch {}
      };
      win.on("move", updateFacingFromBounds);
      win.on("resize", updateFacingFromBounds);

      const html = this.buildHtml(this.currentAccent);
      const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
      void win.loadURL(dataUrl);

      win.webContents.on("did-finish-load", async () => {
        this.isReady = true;
        if (this.win && !this.win.isDestroyed()) {
          try {
            const { db, levelKeys } = await import("@main/level");
            const savedCfg = await db
              .get<string, { soundwaveAnimationsEnabled?: boolean; soundwaveMouseAudioEnabled?: boolean; soundwaveToastVoiceEnabled?: boolean } | null>(
                levelKeys.cerberusAgentConfig,
                { valueEncoding: "json" }
              )
              .catch(() => null);
            if (savedCfg) {
              this.soundwaveSettings = {
                animationsEnabled: savedCfg.soundwaveAnimationsEnabled !== false,
                mouseAudioEnabled: savedCfg.soundwaveMouseAudioEnabled !== false,
                toastVoiceEnabled: savedCfg.soundwaveToastVoiceEnabled !== false,
              };
            }
          } catch {}
          const [avatars, audioPack] = await Promise.all([
            this.getAvatarsMap(),
            loadSoundwaveAudioPack(),
          ]);
          this.avatarSent = true;
          const targetAvatarUri =
            avatars[this.currentMode] || (this.currentMode === "thinking" ? avatars.thinking : avatars.idle);
          const json = JSON.stringify({
            mode: this.currentMode !== "hidden" ? this.currentMode : "listening",
            accentColor: this.currentAccent,
            level: 0,
            avatars,
            avatarUri: targetAvatarUri,
          });
          const audioJson = JSON.stringify(audioPack);
          const settingsJson = JSON.stringify(this.soundwaveSettings);
          const pendingRemainingMs = this.pendingToastAttentionUntil - Date.now();
          this.pendingToastAttentionUntil = 0;
          const pendingToastCall =
            pendingRemainingMs > 0
              ? ` window.__onSoundwaveToast && window.__onSoundwaveToast(${Math.max(2500, pendingRemainingMs)});`
              : "";
          void this.win.webContents
            .executeJavaScript(
              `window.__setSoundwaveSettings && window.__setSoundwaveSettings(${settingsJson}); window.__setAudioPack && window.__setAudioPack(${audioJson}); window.__updateSoundwave && window.__updateSoundwave(${json});${pendingToastCall}`
            )
            .catch(() => {});
          void this.syncUnreadNotifications();
        }
      });

      win.on("closed", () => {
        this.stopDragLoop();
        this.win = null;
        this.isReady = false;
        this.avatarSent = false;
        this.pendingToastAttentionUntil = 0;
      });
    } catch {}
  }
}
