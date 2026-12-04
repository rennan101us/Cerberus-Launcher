import type { AchievementCustomNotificationPosition, AchievementNotificationRequest } from "@types";

export const ACHIEVEMENT_NOTIFICATION_HOST_READY_TIMEOUT = 7_000;

export const ACHIEVEMENT_NOTIFICATION_CONTENT_READY_TIMEOUT = 5_000;

export const ACHIEVEMENT_NOTIFICATION_COMPLETION_TIMEOUT = 8_500;

export type AchievementNotificationRendererEvent =
  | { type: "host-ready" }
  | { type: "content-ready"; requestId: string }
  | { type: "started"; requestId: string }
  | { type: "sound-played"; requestId: string; batchId: string }
  | { type: "finished"; requestId: string }
  | { type: "failed"; requestId?: string; reason?: string };

export interface AchievementNotificationHost {
  readonly webContentsId: number;
  load(): Promise<void>;
  send(channel: string, ...args: unknown[]): void;
  setPosition(position: AchievementCustomNotificationPosition): Promise<void>;
  setContentProtection(isProtected: boolean): void;
  showInactive(): void;
  isVisible(): boolean;
  hide(): void;
  destroy(): void;
  isDestroyed(): boolean;
  onFailure(listener: (reason: string) => void): void;
}

export type TimeoutHandle = ReturnType<typeof setTimeout>;

export type NotificationFallback = (
  requests: AchievementNotificationRequest[],
  soundPlayed: boolean
) => void | Promise<void>;

export interface FallbackReference {
  callback?: NotificationFallback;
  invoked: boolean;
  soundPlayed: boolean;
}

export interface QueueItem {
  request: AchievementNotificationRequest;
  fallback: FallbackReference;
  shown: boolean;
}

export interface AchievementNotificationPresenterDependencies {
  createHost(
    position: AchievementCustomNotificationPosition
  ): Promise<AchievementNotificationHost>;
  setTimeout(callback: () => void, delay: number): TimeoutHandle;
  clearTimeout(timeout: TimeoutHandle): void;
  log(message: string, ...args: unknown[]): void;
  logError(message: string, ...args: unknown[]): void;
}

export type PresenterStage =
  | "idle"
  | "loading"
  | "ready"
  | "positioning"
  | "preparing"
  | "visible";
