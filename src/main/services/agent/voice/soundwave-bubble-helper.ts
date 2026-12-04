import type { Rectangle } from "electron";
import type { CerberusSoundwaveAnnouncement } from "@types";
import { type SoundwaveToastBubble } from "./soundwave-bubble-template";
import { SoundwaveBubbleHelperLayer1 } from "./soundwave-bubble-helper-parts/soundwave-bubble-helper-layer-1";
import { DEFAULT_TOAST_DURATION_MS, TOAST_FADE_MS, MAX_VISIBLE_TOASTS } from "./soundwave-bubble-helper-parts/soundwave-bubble-helper-shared";
export * from "./soundwave-bubble-helper-parts/soundwave-bubble-helper-shared";

export class SoundwaveBubbleHelper extends SoundwaveBubbleHelperLayer1 {
  public static async show(
    announcement: CerberusSoundwaveAnnouncement,
    swBounds: Rectangle,
    accentColor: string
  ): Promise<void> {
    this.lastSwBounds = swBounds;
    this.lastAccent = accentColor || "#16b195";

    const durationMs = Math.max(
      2200,
      announcement.durationMs ?? DEFAULT_TOAST_DURATION_MS
    );
    const id = announcement.id || `sw-toast-${Date.now()}-${Math.random()}`;

    const existingTimer = this.toastTimers.get(id);
    if (existingTimer) clearTimeout(existingTimer);

    const priority = announcement.priority ?? 3;
    const nextToast: SoundwaveToastBubble & { priority?: number } = {
      id,
      title: announcement.title,
      description: announcement.description,
      variant: announcement.variant ?? "info",
      createdAt: Date.now(),
      durationMs,
      fadeMs: Math.min(TOAST_FADE_MS, Math.round(durationMs * 0.35)),
      priority,
    };

    // Fila de prioridade (inspirada no OpenAni/message.js): conquistas (8-9) e voz (10)
    // nunca são expulsas por avisos de menor prioridade.
    const combined = [
      ...this.toasts.filter((t) => t.id !== id),
      nextToast,
    ] as Array<SoundwaveToastBubble & { priority?: number }>;

    combined.sort((a, b) => {
      const pa = a.priority ?? 3;
      const pb = b.priority ?? 3;
      if (pb !== pa) return pb - pa;
      return b.createdAt - a.createdAt;
    });

    this.toasts = combined.slice(0, MAX_VISIBLE_TOASTS);

    const timer = setTimeout(() => {
      this.removeToast(id);
    }, durationMs + 120);
    this.toastTimers.set(id, timer);

    await this.render();
  }

  public static async toggleNotifications(
    swBounds: Rectangle,
    accentColor: string
  ): Promise<void> {
    this.lastSwBounds = swBounds;
    this.lastAccent = accentColor || "#16b195";
    this.notificationsOpen = !this.notificationsOpen;

    if (this.notificationsOpen) {
      await this.refreshNotifications();
    } else {
      await this.render();
    }
  }

  public static isNotificationsOpen(): boolean {
    return this.notificationsOpen;
  }

  public static async reposition(swBounds: Rectangle): Promise<void> {
    this.lastSwBounds = swBounds;
    if (!this.win || this.win.isDestroyed() || !this.win.isVisible()) return;
    await this.render();
  }

  public static hide(): void {
    this.notificationsOpen = false;
    for (const timer of this.toastTimers.values()) clearTimeout(timer);
    this.toastTimers.clear();
    this.toasts = [];
    if (this.win && !this.win.isDestroyed()) {
      this.win.hide();
    }
  }

  public static destroy(): void {
    this.hide();
    if (this.win && !this.win.isDestroyed()) {
      this.win.close();
      this.win = null;
    }
  }
}
