import type { BrowserWindow as BrowserWindowType, Rectangle } from "electron";
import type { LocalNotification } from "@types";
import { buildSoundwaveBubbleHtml, type SoundwaveToastBubble } from "../soundwave-bubble-template";
import { BUBBLE_WIDTH, BUBBLE_GAP, computeScaleFromSoundwave } from "./soundwave-bubble-helper-shared";

export class SoundwaveBubbleHelperLayer1 {
  protected static win: BrowserWindowType | null = null;

  protected static lastAccent = "#16b195";

  protected static lastSwBounds: Rectangle | null = null;

  protected static notificationsOpen = false;

  protected static notifications: LocalNotification[] = [];

  protected static toasts: SoundwaveToastBubble[] = [];

  protected static toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

  protected static computeDesiredHeight(scale: number): number {
    if (this.notificationsOpen) {
      const notifCount = Math.max(1, Math.min(5, this.notifications.length));
      const base = 76 + notifCount * 96 + this.toasts.length * 92;
      return Math.round(Math.min(520, Math.max(180, base)) * Math.min(1.2, scale));
    }
    const toastCount = Math.max(1, this.toasts.length);
    return Math.round(Math.min(420, 48 + toastCount * 108) * Math.min(1.2, scale));
  }

  protected static async computePosition(swBounds: Rectangle): Promise<{
    x: number;
    y: number;
    width: number;
    height: number;
    scale: number;
    facingRight: boolean;
  }> {
    const { screen } = await import("electron");
    const disp = screen.getDisplayMatching(swBounds);
    const area = disp.workArea;
    const scale = computeScaleFromSoundwave(swBounds);
    const width = Math.round(BUBBLE_WIDTH * Math.min(1.25, scale));
    const height = Math.min(area.height - 24, this.computeDesiredHeight(scale));
    const gap = Math.round(BUBBLE_GAP * scale);

    const swCenterX = swBounds.x + swBounds.width / 2;
    const dispCenterX = area.x + area.width / 2;
    const facingRight = swCenterX < dispCenterX;

    let x = facingRight
      ? swBounds.x
      : swBounds.x + swBounds.width - width;
    x = Math.max(area.x + 8, Math.min(area.x + area.width - width - 8, x));

    let y = swBounds.y - height - gap;
    if (y < area.y + 8) {
      y = swBounds.y + swBounds.height + gap;
    }
    y = Math.max(area.y + 8, Math.min(area.y + area.height - height - 8, y));

    return { x, y, width, height, scale, facingRight };
  }

  protected static async render(): Promise<void> {
    if (!this.notificationsOpen && this.toasts.length === 0) {
      if (this.win && !this.win.isDestroyed()) {
        this.win.hide();
      }
      return;
    }
    if (!this.lastSwBounds) return;

    try {
      const { BrowserWindow } = await import("electron");
      const { x, y, width, height, scale, facingRight } =
        await this.computePosition(this.lastSwBounds);

      if (!this.win || this.win.isDestroyed()) {
        this.win = new BrowserWindow({
          width,
          height,
          x,
          y,
          frame: false,
          transparent: true,
          backgroundColor: "#00000000",
          hasShadow: false,
          alwaysOnTop: true,
          skipTaskbar: true,
          fullscreenable: false,
          resizable: false,
          movable: false,
          focusable: true,
          show: false,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
          },
        });
        this.win.setAlwaysOnTop(true, "screen-saver", 2);
        this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        this.win.on("page-title-updated", (event, title) => {
          event.preventDefault();
          void this.handleBubbleAction(title);
        });
        this.win.on("closed", () => {
          this.win = null;
          this.notificationsOpen = false;
        });
      } else {
        this.win.setBounds({ x, y, width, height });
      }

      const html = buildSoundwaveBubbleHtml({
        accentColor: this.lastAccent,
        facingRight,
        scale,
        notificationsOpen: this.notificationsOpen,
        notifications: this.notifications,
        toasts: this.toasts,
      });

      await this.win.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
      );
      if (this.win && !this.win.isDestroyed()) {
        this.win.setAlwaysOnTop(true, "screen-saver", 2);
        this.win.showInactive();
        this.win.moveTop();
      }
    } catch {}
  }

  protected static removeToast(id: string): void {
    const timer = this.toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.toastTimers.delete(id);
    }
    const prevLen = this.toasts.length;
    this.toasts = this.toasts.filter((t) => t.id !== id);
    if (this.toasts.length !== prevLen) {
      void this.render();
    }
  }

  public static async refreshNotifications(): Promise<void> {
    if (!this.notificationsOpen) return;
    try {
      const { LocalNotificationManager } = await import(
        "@main/services/notifications/local-notifications"
      );
      this.notifications = await LocalNotificationManager.getNotifications();
    } catch {
      this.notifications = [];
    }
    await this.render();
  }

  protected static async handleBubbleAction(rawTitle: string): Promise<void> {
    if (rawTitle.startsWith("__SW_BUBBLE_RESIZE__:")) {
      const parts = rawTitle.split(":");
      const measuredHeight = Number(parts[2]);
      if (
        Number.isFinite(measuredHeight) &&
        measuredHeight > 40 &&
        this.win &&
        !this.win.isDestroyed() &&
        this.lastSwBounds
      ) {
        try {
          const { screen } = await import("electron");
          const disp = screen.getDisplayMatching(this.lastSwBounds);
          const area = disp.workArea;
          const scale = computeScaleFromSoundwave(this.lastSwBounds);
          const gap = Math.round(BUBBLE_GAP * scale);
          const current = this.win.getBounds();
          const maxH = this.notificationsOpen ? 520 : 420;
          const nextH = Math.min(area.height - 24, Math.min(maxH, Math.ceil(measuredHeight)));
          if (Math.abs(nextH - current.height) >= 4) {
            let y = this.lastSwBounds.y - nextH - gap;
            if (y < area.y + 8) {
              y = this.lastSwBounds.y + this.lastSwBounds.height + gap;
            }
            y = Math.max(area.y + 8, Math.min(area.y + area.height - nextH - 8, y));
            this.win.setBounds({ x: current.x, y, width: current.width, height: nextH });
          }
        } catch {}
      }
      return;
    }

    if (!rawTitle.startsWith("__SW_BUBBLE_ACT__:")) return;
    const firstSep = rawTitle.indexOf(":", "__SW_BUBBLE_ACT__:".length);
    if (firstSep === -1) return;
    const jsonPart = rawTitle.slice(firstSep + 1);
    let action: { type?: string; id?: string; url?: string };
    try {
      action = JSON.parse(jsonPart);
    } catch {
      return;
    }

    if (action.type === "dismiss-toast" && action.id) {
      this.removeToast(action.id);
      return;
    }

    if (action.type === "close-notifs") {
      this.notificationsOpen = false;
      await this.render();
      return;
    }

    const { LocalNotificationManager } = await import(
      "@main/services/notifications/local-notifications"
    );

    if (action.type === "mark-all-read") {
      await LocalNotificationManager.markAllAsRead();
      await this.refreshNotifications();
      return;
    }

    if (action.type === "delete-notif" && action.id) {
      await LocalNotificationManager.deleteNotification(action.id);
      await this.refreshNotifications();
      return;
    }

    if (action.type === "open-notif" && action.id) {
      await LocalNotificationManager.markAsRead(action.id);
      await this.refreshNotifications();
      if (action.url) {
        const { WindowManager } = await import("@main/services/window-manager");
        WindowManager.redirectToGameWindow(action.url);
      }
    }
  }
}
