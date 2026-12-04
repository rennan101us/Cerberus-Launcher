import { achievementSyncCoordinator, ACHIEVEMENT_SYNC_REQUEST_TIMEOUT_MS } from "../achievement-sync-coordinator";
import fs from "node:fs";
import { SOUVENIR_RETRY_BASE_DELAY_MS, SOUVENIR_RETRY_MAX_DELAY_MS, SOUVENIR_TERMINAL_RETENTION_MS, SOUVENIR_PAUSED_RETENTION_MS, SOUVENIR_SYNC_METADATA_TIMEOUT_MS } from "@main/constants";
import { db, gamesSublevel, gamesShopAssetsSublevel, gamesArtworkSelectionSublevel, levelKeys } from "@main/level";
import { composeAssetsWithArtwork } from "@shared";
import type { AchievementSouvenirSyncDetails, AchievementSouvenirSyncItem, AchievementSouvenirSyncStatus, PendingAchievementSouvenir, PendingSouvenirAchievement, Game, SteamAchievement, UpdatedUnlockedAchievements, User } from "@types";
import { HydraApi } from "../../hydra-api";
import { achievementsLogger } from "../../logger";
import { WindowManager } from "../../window-manager";
import { AchievementMemoryStore } from "../achievement-memory-store";
import { PendingGroupedSouvenirStore } from "../grouped-souvenir-store";
import { getAchievementSouvenirSyncStatusForOwner } from "../grouped-souvenir-sync-status";
import { getGameAchievementData } from "../get-game-achievement-data";
import { reconcileAchievementMemory as reconcileMemory } from "../reconcile-achievement-memory";
import { buildGroupedSouvenirSyncPayload } from "../grouped-souvenir-payload";
import { buildAchievementSouvenirSyncItem } from "../grouped-souvenir-sync-item";

export const CONCURRENT_UPDATE_ATTEMPTS = 3;

export const CONCURRENT_UPDATE_RETRY_DELAY_MS = 250;

export const INCOMPLETE_UPLOAD_REAUTHORIZE_ATTEMPTS = 3;

export const REJECTED_REQUEST_ATTEMPTS = 20;

export const AUTOMATIC_RETRY_ATTEMPTS = 200;

export const RETENTION_BY_STATUS: Partial<
  Record<PendingAchievementSouvenir["status"], number>
> = {
  terminal: SOUVENIR_TERMINAL_RETENTION_MS,
  paused: SOUVENIR_PAUSED_RETENTION_MS,
};

export const getRetryDelay = (attemptCount: number) =>
  Math.min(
    SOUVENIR_RETRY_BASE_DELAY_MS * 2 ** Math.max(0, attemptCount - 1),
    SOUVENIR_RETRY_MAX_DELAY_MS
  );

export const getCurrentUser = () =>
  db.get<string, User>(levelKeys.user, { valueEncoding: "json" });

export const EMPTY_SYNC_STATUS: AchievementSouvenirSyncStatus = {
  pendingCount: 0,
  failedCount: 0,
  errorCodes: [],
};

export const EMPTY_SYNC_DETAILS: AchievementSouvenirSyncDetails = {
  status: EMPTY_SYNC_STATUS,
  items: [],
};

export interface GroupedSouvenirRunResult {
  syncedCount: number;
  missingScreenshotCount: number;
}

export const EMPTY_RUN_RESULT: GroupedSouvenirRunResult = {
  syncedCount: 0,
  missingScreenshotCount: 0,
};

export const getCurrentOwner = async () => {
  if (!HydraApi.isLoggedIn()) return null;
  return (await getCurrentUser().catch(() => null))?.id ?? null;
};

export const getAchievementSouvenirSyncStatus = async () => {
  const ownerId = await getCurrentOwner();
  if (!ownerId) return EMPTY_SYNC_STATUS;

  const souvenirs = await PendingGroupedSouvenirStore.list();
  return getAchievementSouvenirSyncStatusForOwner(souvenirs, ownerId);
};

export interface SouvenirSyncMetadata {
  game: Game | null;
  catalogue: SteamAchievement[];
}

export const getCleanupAchievementData = async (game: Game) => {
  const fallback = () =>
    AchievementMemoryStore.get(game.shop, game.objectId)?.achievements ?? [];
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<SteamAchievement[]>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(fallback());
    }, SOUVENIR_SYNC_METADATA_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      getGameAchievementData(game.objectId, game.shop, true, undefined, {
        signal: controller.signal,
        timeout: SOUVENIR_SYNC_METADATA_TIMEOUT_MS,
      }).catch(fallback),
      deadline,
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export const getSouvenirSyncMetadata = async (
  gameKey: string
): Promise<SouvenirSyncMetadata> => {
  const game = await gamesSublevel.get(gameKey).catch(() => null);
  if (!game) return { game: null, catalogue: [] };

  const [assets, selection, catalogue] = await Promise.all([
    gamesShopAssetsSublevel.get(gameKey).catch(() => null),
    gamesArtworkSelectionSublevel.get(gameKey).catch(() => null),
    getCleanupAchievementData(game),
  ]);
  const artwork = composeAssetsWithArtwork(assets ?? null, selection);
  return {
    game: { ...game, iconUrl: artwork?.iconUrl ?? game.iconUrl },
    catalogue,
  };
};

export const getAchievementSouvenirSyncDetails = async () => {
  const ownerId = await getCurrentOwner();
  if (!ownerId) return EMPTY_SYNC_DETAILS;

  const souvenirs = await PendingGroupedSouvenirStore.list();
  const ownedSouvenirs = souvenirs
    .filter((souvenir) => souvenir.ownerId === ownerId)
    .toSorted((a, b) => b.capturedAt - a.capturedAt);

  const metadataByGame = new Map<string, Promise<SouvenirSyncMetadata>>();
  const toSyncItem = async (
    souvenir: PendingAchievementSouvenir
  ): Promise<AchievementSouvenirSyncItem> => {
    let metadata = metadataByGame.get(souvenir.gameKey);
    if (!metadata) {
      metadata = getSouvenirSyncMetadata(souvenir.gameKey);
      metadataByGame.set(souvenir.gameKey, metadata);
    }
    const { game, catalogue } = await metadata;
    return buildAchievementSouvenirSyncItem(souvenir, game, catalogue);
  };

  return {
    status: getAchievementSouvenirSyncStatusForOwner(souvenirs, ownerId),
    items: await Promise.all(ownedSouvenirs.map(toSyncItem)),
  } satisfies AchievementSouvenirSyncDetails;
};

export const publishAchievementSouvenirSyncStatus = async () => {
  const status = await getAchievementSouvenirSyncStatus();
  WindowManager.sendToAppWindows("on-achievement-souvenir-sync-status", status);
  return status;
};

export const isRetryDue = (souvenir: PendingAchievementSouvenir, now: number) => {
  if (souvenir.status !== "pending") return false;
  if (!souvenir.lastAttemptAt) return true;

  return now - souvenir.lastAttemptAt >= getRetryDelay(souvenir.attemptCount);
};

export const markSouvenirTerminal = async (
  pending: PendingAchievementSouvenir,
  errorCode: string
) => {
  await PendingGroupedSouvenirStore.put({
    ...pending,
    status: "terminal",
    recoveryMode: undefined,
    recoveryAchievements: undefined,
    pausedSubscriptionExpiresAt: undefined,
    lastErrorCode: errorCode,
    lastAttemptAt: Date.now(),
  });
  achievementsLogger.warn("Stopped grouped souvenir synchronization", {
    clientId: pending.clientId,
    errorCode,
  });
};

export const pauseSouvenir = async (
  pending: PendingAchievementSouvenir,
  errorCode: string
) => {
  await PendingGroupedSouvenirStore.put({
    ...pending,
    status: "paused",
    lastErrorCode: errorCode,
  });
  achievementsLogger.warn("Paused grouped souvenir synchronization", {
    clientId: pending.clientId,
    errorCode,
  });
};

export const getRetentionExpiresAt = (souvenir: PendingAchievementSouvenir) => {
  const retention = RETENTION_BY_STATUS[souvenir.status];
  if (!retention || !souvenir.lastAttemptAt) return undefined;
  return souvenir.lastAttemptAt + retention;
};

export const removeExpiredRecord = async (souvenir: PendingAchievementSouvenir) => {
  try {
    await fs.promises.rm(souvenir.screenshotPath, { force: true });
  } catch (error) {
    achievementsLogger.error(
      "Failed to delete expired grouped souvenir screenshot",
      { clientId: souvenir.clientId, error }
    );
    return;
  }
  await PendingGroupedSouvenirStore.delete(souvenir.clientId);
};

export const removeExpiredRecords = async (
  pending: PendingAchievementSouvenir[],
  now: number
) => {
  const isExpired = (souvenir: PendingAchievementSouvenir) => {
    const expiresAt = getRetentionExpiresAt(souvenir);
    return expiresAt !== undefined && now >= expiresAt;
  };
  await Promise.all(pending.filter(isExpired).map(removeExpiredRecord));
  return pending.filter((souvenir) => !isExpired(souvenir));
};

export const reconcileAchievementMemory = async (
  response: UpdatedUnlockedAchievements,
  ownerId: string
) => {
  const context = HydraApi.getAuthContext();
  if (context?.userId !== ownerId)
    throw new Error("achievement-sync-context-changed");
  return achievementSyncCoordinator.runMerge(
    levelKeys.game(response.shop, response.objectId),
    (current) => reconcileMemory(response, current),
    () => HydraApi.isAuthContextCurrent(context)
  );
};

export const synchronizeAchievements = (
  pending: PendingAchievementSouvenir,
  achievements: PendingSouvenirAchievement[],
  includeSouvenir: boolean
) => {
  const context = HydraApi.getAuthContext();
  if (context?.userId !== pending.ownerId)
    throw new Error("achievement-sync-context-changed");
  return achievementSyncCoordinator.runRequest(
    pending.gameKey,
    () =>
      HydraApi.put<UpdatedUnlockedAchievements>(
        "/profile/games/achievements",
        buildGroupedSouvenirSyncPayload(pending, achievements, includeSouvenir),
        { authContext: context, timeout: ACHIEVEMENT_SYNC_REQUEST_TIMEOUT_MS }
      ),
    () => HydraApi.isAuthContextCurrent(context)
  );
};
