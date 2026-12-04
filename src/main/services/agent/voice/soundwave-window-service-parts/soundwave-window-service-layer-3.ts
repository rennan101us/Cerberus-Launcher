import { SoundwaveBubbleHelper } from "../soundwave-bubble-helper";
import { SoundwaveWindowServiceLayer2 } from "./soundwave-window-service-layer-2";
import { BASE_WIN_WIDTH, BASE_WIN_HEIGHT } from "./soundwave-window-service-shared";

export class SoundwaveWindowServiceLayer3 extends SoundwaveWindowServiceLayer2 {
  protected static schedulePersistBounds(): void {
    if (!this.win || this.win.isDestroyed() || this.isProgrammaticMove) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      if (!this.win || this.win.isDestroyed()) return;
      const bounds = this.win.getBounds();
      const computedScale = Math.max(
        0.65,
        Math.min(2.4, bounds.height / BASE_WIN_HEIGHT)
      );
      this.currentScale = computedScale;
      void import("@main/level")
        .then(({ db, levelKeys }) =>
          db.put(
            levelKeys.soundwaveState,
            {
              x: bounds.x,
              y: bounds.y,
              width: bounds.width,
              height: bounds.height,
              scale: computedScale,
            } as unknown as string,
            { valueEncoding: "json" }
          )
        )
        .catch(() => {});
    }, 250);
  }

  protected static async loadPersistedBounds(): Promise<{
    x: number;
    y: number;
    width: number;
    height: number;
    scale: number;
  } | null> {
    try {
      const { db, levelKeys } = await import("@main/level");
      const raw = (await db
        .get(levelKeys.soundwaveState, { valueEncoding: "json" })
        .catch(() => null)) as {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        scale?: number;
      } | null;
      if (
        raw &&
        typeof raw.x === "number" &&
        typeof raw.y === "number" &&
        typeof raw.width === "number" &&
        typeof raw.height === "number"
      ) {
        return {
          x: raw.x,
          y: raw.y,
          width: raw.width,
          height: raw.height,
          scale:
            typeof raw.scale === "number"
              ? Math.max(0.65, Math.min(2.4, raw.scale))
              : Math.max(0.65, Math.min(2.4, raw.height / BASE_WIN_HEIGHT)),
        };
      }
    } catch {
      // Ignore if not yet stored
    }
    return null;
  }

  public static applyScale(scale: number): void {
    this.currentScale = Math.max(0.65, Math.min(2.4, scale));
    if (!this.win || this.win.isDestroyed()) return;
    const newW = Math.round(BASE_WIN_WIDTH * this.currentScale);
    const newH = Math.round(BASE_WIN_HEIGHT * this.currentScale);
    this.win.setSize(newW, newH);
    this.schedulePersistBounds();
  }

  public static hide(): void {
    this.stopDragLoop();
    SoundwaveBubbleHelper.hide();
    if (this.win && !this.win.isDestroyed()) {
      this.win.hide();
    }
  }

  public static async closeAndStopVoice(): Promise<void> {
    this.currentMode = "hidden";
    this.hide();
    try {
      const wmMod = await import("@main/services/window-manager").catch(() => null);
      wmMod?.WindowManager?.sendToAppWindows?.("agent:soundwave-closed");
    } catch {}
  }

  protected static async showContextMenu(): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      const { Menu } = await import("electron");
      const menu = Menu.buildFromTemplate([
        {
          label: "Minimizar",
          click: () => {
            this.isUserMinimized = true;
            if (this.win && !this.win.isDestroyed()) {
              this.win.minimize();
            }
          },
        },
        {
          label: "Escalonar Tamanho",
          submenu: [
            {
              label: "Pequeno (75%)",
              type: "radio",
              checked: Math.abs(this.currentScale - 0.75) < 0.08,
              click: () => this.applyScale(0.75),
            },
            {
              label: "Padrão (100%)",
              type: "radio",
              checked: Math.abs(this.currentScale - 1.0) < 0.08,
              click: () => this.applyScale(1.0),
            },
            {
              label: "Grande (135%)",
              type: "radio",
              checked: Math.abs(this.currentScale - 1.35) < 0.08,
              click: () => this.applyScale(1.35),
            },
            {
              label: "Extra Grande (175%)",
              type: "radio",
              checked: Math.abs(this.currentScale - 1.75) < 0.08,
              click: () => this.applyScale(1.75),
            },
          ],
        },
        { type: "separator" },
        {
          label: "Fechar",
          click: () => {
            void this.closeAndStopVoice();
          },
        },
      ]);
      menu.popup({ window: this.win });
    } catch {}
  }

  protected static async applyDodgeRightOffset(avoidRightOffset: number): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    const safeOffset = Math.max(0, Math.round(avoidRightOffset));
    if (safeOffset === this.lastAvoidRightOffset) return;
    this.lastAvoidRightOffset = safeOffset;

    try {
      const { screen } = await import("electron");
      const wmMod = await import("@main/services/window-manager").catch(() => null);
      const mainBounds = wmMod?.WindowManager?.mainWindow?.isDestroyed?.() === false
        ? wmMod.WindowManager.mainWindow.getBounds()
        : null;
      const bounds = this.win.getBounds();
      const disp = screen.getDisplayMatching(bounds);
      const area = disp.workArea;

      if (safeOffset > 0) {
        const refRight = mainBounds ? mainBounds.x + mainBounds.width : area.x + area.width;
        const dockLeftEdge = refRight - safeOffset;
        if (bounds.x + bounds.width > dockLeftEdge - 8) {
          if (this.savedXBeforeDodge === null) {
            this.savedXBeforeDodge = bounds.x;
          }
          const targetX = Math.max(area.x + 16, dockLeftEdge - bounds.width - 16);
          this.isProgrammaticMove = true;
          this.win.setPosition(Math.round(targetX), bounds.y);
          setTimeout(() => {
            this.isProgrammaticMove = false;
          }, 120);
        }
      } else if (this.savedXBeforeDodge !== null) {
        const restoreX = Math.max(
          area.x + 8,
          Math.min(area.x + area.width - bounds.width - 8, this.savedXBeforeDodge)
        );
        this.savedXBeforeDodge = null;
        this.isProgrammaticMove = true;
        this.win.setPosition(Math.round(restoreX), bounds.y);
        setTimeout(() => {
          this.isProgrammaticMove = false;
        }, 120);
      }
    } catch {}
  }
}
