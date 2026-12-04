import { randomInt } from "node:crypto";
import type { GameShop, UnlockedAchievement } from "@types";
import type { HydraApiAuthContext } from "../../hydra-auth-context";
import { db } from "@main/level";
import { ACHIEVEMENT_SYNC_RETRY_DELAY_MS, ACHIEVEMENT_SYNC_MAX_RETRY_DELAY_MS, ACHIEVEMENT_SYNC_MAX_RETRY_EXPONENT, ACHIEVEMENT_SYNC_RETRY_JITTER_DIVISOR, ACHIEVEMENT_SYNC_RETRYABLE_CLIENT_STATUSES } from "../achievement-sync-coordinator";
import { getRetryAfterMs } from "../retry-after";

export type PendingAchievementSync = {
  revision: string;
  context: HydraApiAuthContext;
  gameKey: string;
  remoteId: string;
  shop: GameShop;
  objectId: string;
  achievements: UnlockedAchievement[];
  attempts: number;
  nextAttemptAt: number;
  serverErrors?: number;
  terminal?: boolean;
};

export const pending = db.sublevel<string, PendingAchievementSync>(
  "pending-achievement-sync",
  { valueEncoding: "json" }
);

export const keyOf = (context: HydraApiAuthContext, gameKey: string) =>
  JSON.stringify([context.environment, context.userId, gameKey]);

export const getAchievementSyncRetryDelay = (
  error: unknown,
  attempts: number
) => {
  const serverDelay = getRetryAfterMs(error);
  const backoff = Math.min(
    ACHIEVEMENT_SYNC_MAX_RETRY_DELAY_MS,
    ACHIEVEMENT_SYNC_RETRY_DELAY_MS *
      2 ** Math.min(attempts, ACHIEVEMENT_SYNC_MAX_RETRY_EXPONENT)
  );
  const jitter = randomInt(
    0,
    Math.floor(backoff / ACHIEVEMENT_SYNC_RETRY_JITTER_DIVISOR) + 1
  );
  return Math.max(
    Math.min(serverDelay, ACHIEVEMENT_SYNC_MAX_RETRY_DELAY_MS),
    backoff + jitter
  );
};

export const isRetryableAchievementSyncStatus = (status: number) =>
  status >= 500 || ACHIEVEMENT_SYNC_RETRYABLE_CLIENT_STATUSES.includes(status);

export const toAchievementSyncEntry = ({
  name,
  unlockTime,
  hardcoreUnlockTime,
}: UnlockedAchievement) =>
  hardcoreUnlockTime == null
    ? { name, unlockTime }
    : { name, unlockTime: hardcoreUnlockTime, hardcore: true };

export const toAchievementSyncPayload = (item: PendingAchievementSync) => ({
  id: item.remoteId,
  achievements: item.achievements.map(toAchievementSyncEntry),
});

export const fingerprintOf = (remoteId: string, achievements: UnlockedAchievement[]) =>
  JSON.stringify([
    remoteId,
    achievements
      .map(toAchievementSyncEntry)
      .map((entry) => ({ ...entry, name: entry.name.toUpperCase() }))
      .toSorted((a, b) => a.name.localeCompare(b.name)),
  ]);
