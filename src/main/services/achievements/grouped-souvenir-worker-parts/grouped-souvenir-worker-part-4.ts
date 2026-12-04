import { SOUVENIR_TERMINAL_RETENTION_MS } from "@main/constants";
import { gamesSublevel } from "@main/level";
import { HydraApi } from "../../hydra-api";
import { WindowManager } from "../../window-manager";
import { PendingGroupedSouvenirStore } from "../grouped-souvenir-store";
import { GAME_NOT_FOUND_ERROR_CODE } from "../grouped-souvenir-retry-policy";
import { EMPTY_RUN_RESULT, getCurrentUser, removeExpiredRecords, markSouvenirTerminal, isRetryDue, publishAchievementSouvenirSyncStatus, getRetryDelay } from "./grouped-souvenir-worker-part-1";
import { processPendingSouvenir } from "./grouped-souvenir-worker-part-3";
import type { GroupedSouvenirRunResult } from "./grouped-souvenir-worker-part-1";

export class GroupedSouvenirWorker {
  private running: Promise<GroupedSouvenirRunResult> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private queueChanges: Promise<unknown> = Promise.resolve();

  public serializeQueueChanges<T>(change: () => Promise<T>): Promise<T> {
    const result = this.queueChanges.then(change);
    this.queueChanges = result.catch(() => undefined);
    return result;
  }

  public trigger() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    if (!this.running) {
      this.running = this.serializeQueueChanges(() => this.run()).finally(
        () => {
          this.running = null;
          void this.scheduleNextRun();
        }
      );
    }

    return this.running;
  }

  public stop() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  public waitForIdle() {
    return this.running ?? Promise.resolve(EMPTY_RUN_RESULT);
  }

  public async resumeAfterSubscriptionRefresh(
    ownerId: string,
    expiresAt: Date | string | null
  ) {
    const expiration = new Date(expiresAt ?? 0).getTime();
    if (
      !HydraApi.isLoggedIn() ||
      expiration <= Date.now() ||
      !Number.isFinite(expiration)
    )
      return;
    const canRun = await this.serializeQueueChanges(async () => {
      const user = await getCurrentUser().catch(() => null);
      if (
        !HydraApi.isLoggedIn() ||
        user?.id !== ownerId ||
        expiration <= Date.now()
      )
        return false;

      const pending = await PendingGroupedSouvenirStore.list();
      for (const souvenir of pending) {
        const rejectedUnderSameSubscription =
          souvenir.pausedSubscriptionExpiresAt === expiration;
        if (
          souvenir.ownerId !== ownerId ||
          souvenir.status !== "paused" ||
          rejectedUnderSameSubscription
        )
          continue;

        await PendingGroupedSouvenirStore.put({
          ...souvenir,
          status: "pending",
          pausedSubscriptionExpiresAt: undefined,
          lastAttemptAt: undefined,
        });
      }
      return true;
    });
    if (canRun) await this.trigger();
  }

  private async run(): Promise<GroupedSouvenirRunResult> {
    if (!HydraApi.isLoggedIn()) return EMPTY_RUN_RESULT;

    const user = await getCurrentUser().catch(() => null);
    if (!user?.id) return EMPTY_RUN_RESULT;

    const now = Date.now();
    const pending = await removeExpiredRecords(
      await PendingGroupedSouvenirStore.list(),
      now
    );
    const result = { ...EMPTY_RUN_RESULT };

    for (const souvenir of pending) {
      if (souvenir.ownerId !== user.id || souvenir.status === "terminal")
        continue;
      const game = await gamesSublevel.get(souvenir.gameKey).catch(() => null);
      if (game?.isDeleted) {
        await markSouvenirTerminal(souvenir, GAME_NOT_FOUND_ERROR_CODE);
        continue;
      }
      if (!isRetryDue(souvenir, now)) continue;
      const outcome = await processPendingSouvenir(souvenir);
      if (outcome === "synced") result.syncedCount += 1;
      if (outcome === "missing-screenshot") {
        result.missingScreenshotCount += 1;
      }
    }

    await publishAchievementSouvenirSyncStatus();
    if (result.syncedCount > 0) {
      WindowManager.sendToAppWindows(
        "on-achievement-souvenir-sync-completed",
        result.syncedCount
      );
    }
    if (result.missingScreenshotCount > 0) {
      WindowManager.sendToAppWindows(
        "on-achievement-souvenir-screenshots-missing",
        result.missingScreenshotCount
      );
    }
    return result;
  }

  private async scheduleNextRun() {
    if (!HydraApi.isLoggedIn()) return;

    const user = await getCurrentUser().catch(() => null);
    if (!user?.id) return;

    const now = Date.now();
    const pending = await PendingGroupedSouvenirStore.list();
    const nextRetryAt = pending
      .filter(
        (souvenir) =>
          souvenir.ownerId === user.id && souvenir.status === "pending"
      )
      .map(
        (souvenir) =>
          (souvenir.lastAttemptAt ?? 0) + getRetryDelay(souvenir.attemptCount)
      )
      .toSorted((a, b) => a - b)[0];
    const nextTerminalCleanupAt = pending
      .filter(
        (souvenir) =>
          souvenir.ownerId === user.id &&
          souvenir.status === "terminal" &&
          souvenir.lastAttemptAt !== undefined
      )
      .map(
        (souvenir) => souvenir.lastAttemptAt! + SOUVENIR_TERMINAL_RETENTION_MS
      )
      .filter((cleanupAt) => cleanupAt > now)
      .toSorted((a, b) => a - b)[0];
    const nextRunAt = [nextRetryAt, nextTerminalCleanupAt]
      .filter((value): value is number => value !== undefined)
      .toSorted((a, b) => a - b)[0];

    if (nextRunAt === undefined) return;
    const delay = Math.max(0, nextRunAt - now);
    this.retryTimer = setTimeout(() => void this.trigger(), delay);
    this.retryTimer.unref?.();
  }
}

export const groupedSouvenirWorker = new GroupedSouvenirWorker();
