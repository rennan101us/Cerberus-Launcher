import type { AchievementCustomNotificationPosition, AchievementNotificationRequest } from "@types";
import { ACHIEVEMENT_NOTIFICATION_HOST_READY_TIMEOUT, ACHIEVEMENT_NOTIFICATION_CONTENT_READY_TIMEOUT } from "./achievement-notification-presenter-shared";
import type { AchievementNotificationHost, TimeoutHandle, NotificationFallback, FallbackReference, QueueItem, AchievementNotificationPresenterDependencies, PresenterStage } from "./achievement-notification-presenter-shared";

export class AchievementNotificationPresenterLayer1 {
  protected queue: QueueItem[] = [];

  protected activeItem: QueueItem | null = null;

  protected host: AchievementNotificationHost | null = null;

  protected stage: PresenterStage = "idle";

  protected requestSequence = 0;

  protected batchSequence = 0;

  protected generation = 0;

  protected creatingHost = false;

  protected watchdog: TimeoutHandle | null = null;

  protected warmPosition: AchievementCustomNotificationPosition | null = null;

  protected warmHostWaiters: (() => void)[] = [];

  protected shutdownRequested = false;

  constructor(
    protected readonly dependencies: AchievementNotificationPresenterDependencies
  ) {}

  protected nextBatchId(): string {
    this.batchSequence += 1;
    return `achievement-notification-batch-${this.batchSequence}`;
  }

  protected nextRequestId(): string {
    this.requestSequence += 1;
    return `achievement-notification-${this.requestSequence}`;
  }

  protected clearWatchdog(): void {
    if (!this.watchdog) return;
    this.dependencies.clearTimeout(this.watchdog);
    this.watchdog = null;
  }

  protected destroyCurrentHost(): void {
    const host = this.host;
    this.host = null;

    if (!host || host.isDestroyed()) return;

    try {
      host.hide();
      host.destroy();
    } catch (error) {
      this.dependencies.logError(
        "Failed to destroy achievement notification window",
        error
      );
    }
  }

  protected settleWarmHostWaiters(): void {
    const waiters = this.warmHostWaiters;
    this.warmHostWaiters = [];
    for (const resolve of waiters) resolve();
  }

  protected failHost(reason: string, error?: unknown): void {
    if (!this.host && !this.creatingHost && !this.queue.length) return;

    this.dependencies.logError(
      `Achievement notification host failed: ${reason}`,
      ...(error === undefined ? [] : [error])
    );

    const failedItems = [
      ...(this.activeItem ? [this.activeItem] : []),
      ...this.queue,
    ];

    this.generation += 1;
    this.queue = [];
    this.activeItem = null;
    this.creatingHost = false;
    this.clearWatchdog();
    this.destroyCurrentHost();
    this.stage = "idle";
    this.settleWarmHostWaiters();

    const fallbacks = new Map<
      FallbackReference,
      {
        callback: NotificationFallback;
        requests: AchievementNotificationRequest[];
      }
    >();

    for (const item of failedItems) {
      const callback = item.fallback.callback;
      if (!callback || item.fallback.invoked || item.shown) {
        continue;
      }

      const group = fallbacks.get(item.fallback) ?? {
        callback,
        requests: [],
      };
      group.requests.push(item.request);
      fallbacks.set(item.fallback, group);
    }

    for (const [fallback, { callback, requests }] of fallbacks) {
      fallback.invoked = true;
      void Promise.resolve()
        .then(() => callback(requests, fallback.soundPlayed))
        .catch((fallbackError) => {
          this.dependencies.logError(
            "Achievement notification fallback failed",
            fallbackError
          );
        });
    }
  }

  protected startWatchdog(delay: number, reason: string): void {
    this.clearWatchdog();
    this.watchdog = this.dependencies.setTimeout(() => {
      this.watchdog = null;
      this.failHost(reason);
    }, delay);
  }

  protected ensureHost(): void {
    if (this.host || this.creatingHost) return;
    const position = this.queue[0]?.request.position ?? this.warmPosition;
    if (!position) return;

    const generation = this.generation;
    this.creatingHost = true;

    void this.dependencies
      .createHost(position)
      .then((host) => {
        if (
          generation !== this.generation ||
          (!this.queue.length && !this.warmPosition)
        ) {
          if (!host.isDestroyed()) host.destroy();
          return;
        }

        this.creatingHost = false;
        this.host = host;
        this.stage = "loading";

        host.onFailure((reason) => {
          if (this.host !== host) return;
          this.failHost(reason);
        });

        this.startWatchdog(
          ACHIEVEMENT_NOTIFICATION_HOST_READY_TIMEOUT,
          "notification renderer did not become ready"
        );

        void host.load().catch((error) => {
          if (this.host !== host) return;
          this.failHost("failed to load notification renderer", error);
        });
      })
      .catch((error) => {
        if (generation !== this.generation) return;
        this.creatingHost = false;
        this.failHost("failed to create notification window", error);
      });
  }

  protected destroyHost(): void {
    this.generation += 1;
    this.clearWatchdog();
    this.destroyCurrentHost();
    this.stage = "idle";
    this.settleWarmHostWaiters();
    this.dependencies.log("Achievement notification window destroyed");
  }

  protected processNext(): void {
    const host = this.host;
    if (!host || host.isDestroyed() || this.stage !== "ready") return;

    const nextItem = this.queue.shift();
    if (!nextItem) {
      if (!this.warmPosition) this.destroyHost();
      return;
    }

    this.activeItem = nextItem;
    this.stage = "positioning";
    const requestId = nextItem.request.id;

    void host
      .setPosition(nextItem.request.position)
      .then(() => {
        if (
          this.host !== host ||
          this.activeItem?.request.id !== requestId ||
          this.stage !== "positioning"
        ) {
          return;
        }

        this.stage = "preparing";
        this.dependencies.log(
          `Achievement notification prepared: ${requestId} (${nextItem.request.type}, ${this.queue.length} queued)`
        );
        host.send("prepare-achievement-notification", nextItem.request);
        this.startWatchdog(
          ACHIEVEMENT_NOTIFICATION_CONTENT_READY_TIMEOUT,
          "notification content did not become ready"
        );
      })
      .catch((error) => {
        if (this.host !== host) return;
        this.failHost("failed to position notification window", error);
      });
  }

  protected present(): void {
    this.ensureHost();
    if (!this.activeItem) this.processNext();
  }
}
