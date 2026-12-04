import type { AchievementCustomNotificationPosition, AchievementNotificationInfo } from "@types";
import { AchievementNotificationPresenterLayer1 } from "./achievement-notification-presenter-parts/achievement-notification-presenter-layer-1";
import { ACHIEVEMENT_NOTIFICATION_COMPLETION_TIMEOUT } from "./achievement-notification-presenter-parts/achievement-notification-presenter-shared";
import type { AchievementNotificationRendererEvent, AchievementNotificationHost, NotificationFallback, FallbackReference } from "./achievement-notification-presenter-parts/achievement-notification-presenter-shared";
export * from "./achievement-notification-presenter-parts/achievement-notification-presenter-shared";

export class AchievementNotificationPresenter extends AchievementNotificationPresenterLayer1 {
  public enqueueAchievements(
    position: AchievementCustomNotificationPosition,
    achievements: AchievementNotificationInfo[],
    fallback?: NotificationFallback
  ): void {
    if (this.shutdownRequested || !achievements.length) return;

    const fallbackReference: FallbackReference = {
      callback: fallback,
      invoked: false,
      soundPlayed: false,
    };
    const batchId = this.nextBatchId();

    this.queue.push(
      ...achievements.map((achievement) => ({
        request: {
          id: this.nextRequestId(),
          batchId,
          type: "achievement" as const,
          position,
          achievement,
        },
        fallback: fallbackReference,
        shown: false,
      }))
    );

    this.present();
  }

  public enqueueCombined(
    position: AchievementCustomNotificationPosition,
    gameCount: number,
    achievementCount: number,
    fallback?: NotificationFallback
  ): void {
    if (this.shutdownRequested || gameCount <= 0 || achievementCount <= 0) {
      return;
    }

    this.queue.push({
      request: {
        id: this.nextRequestId(),
        batchId: this.nextBatchId(),
        type: "combined",
        position,
        gameCount,
        achievementCount,
      },
      fallback: { callback: fallback, invoked: false, soundPlayed: false },
      shown: false,
    });

    this.present();
  }

  public keepWarm(
    position: AchievementCustomNotificationPosition
  ): Promise<void> {
    if (this.shutdownRequested) return Promise.resolve();
    this.warmPosition = position;
    this.ensureHost();
    if (!this.creatingHost && this.stage !== "loading") {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.warmHostWaiters.push(resolve));
  }

  public releaseWarm(): void {
    if (!this.warmPosition) return;
    this.warmPosition = null;
    this.settleWarmHostWaiters();
    if (!this.activeItem && !this.queue.length && this.stage === "ready") {
      this.destroyHost();
    }
  }

  public notifyThemeUpdated(): void {
    if (!this.host || this.host.isDestroyed()) return;
    this.host.send("on-custom-theme-updated");
  }

  protected handleHostReadyEvent(): void {
    if (this.stage !== "loading") return;
    this.clearWatchdog();
    this.stage = "ready";
    this.settleWarmHostWaiters();
    this.processNext();
  }

  protected handleFailedEvent(
    event: Extract<AchievementNotificationRendererEvent, { type: "failed" }>
  ): void {
    if (event.requestId && event.requestId !== this.activeItem?.request.id) {
      return;
    }

    this.failHost(event.reason ?? "notification renderer failed");
  }

  protected handleContentReadyEvent(
    host: AchievementNotificationHost,
    requestId: string
  ): void {
    if (this.stage !== "preparing") return;

    this.clearWatchdog();
    this.stage = "visible";

    try {
      this.dependencies.log(`Achievement notification showing: ${requestId}`);
      host.setContentProtection(false);
      host.showInactive();
      host.send("start-achievement-notification", requestId, host.isVisible());
      this.startWatchdog(
        ACHIEVEMENT_NOTIFICATION_COMPLETION_TIMEOUT,
        "notification animation timed out"
      );
    } catch (error) {
      if (this.host === host) {
        this.failHost("failed to start notification", error);
      }
    }
  }

  protected handleFinishedEvent(host: AchievementNotificationHost): void {
    if (this.stage !== "visible") return;

    this.dependencies.log(
      `Achievement notification finished: ${this.activeItem?.request.id}`
    );
    this.clearWatchdog();
    try {
      host.hide();
    } catch (error) {
      this.dependencies.logError(
        "Failed to hide achievement notification window",
        error
      );
    }

    this.activeItem = null;

    if (this.queue.length) {
      this.stage = "ready";
      this.processNext();
    } else if (this.warmPosition) {
      this.stage = "ready";
    } else {
      this.destroyHost();
    }
  }

  public handleRendererEvent(
    senderId: number,
    event: AchievementNotificationRendererEvent
  ): void {
    const host = this.host;
    if (!host || host.isDestroyed() || host.webContentsId !== senderId) return;

    if (event.type === "host-ready") {
      this.handleHostReadyEvent();
      return;
    }

    if (event.type === "failed") {
      this.handleFailedEvent(event);
      return;
    }

    if (event.type === "sound-played") {
      if (this.activeItem?.request.batchId !== event.batchId) return;
      this.activeItem.fallback.soundPlayed = true;
      if (this.activeItem.request.id === event.requestId) {
        this.activeItem.shown = true;
      }
      return;
    }

    if (this.activeItem?.request.id !== event.requestId) return;
    const activeRequest = this.activeItem.request;

    if (event.type === "content-ready") {
      this.handleContentReadyEvent(host, activeRequest.id);
      return;
    }

    if (event.type === "started") {
      if (this.stage !== "visible") return;
      this.dependencies.log(
        `Achievement notification started: ${event.requestId}`
      );
      this.activeItem.shown = true;
      return;
    }

    this.handleFinishedEvent(host);
  }

  public dispose(): void {
    this.generation += 1;
    this.warmPosition = null;
    this.queue = [];
    this.activeItem = null;
    this.creatingHost = false;
    this.clearWatchdog();
    this.destroyCurrentHost();
    this.stage = "idle";
    this.settleWarmHostWaiters();
  }

  public shutdown(): void {
    this.shutdownRequested = true;
    this.dispose();
  }
}
