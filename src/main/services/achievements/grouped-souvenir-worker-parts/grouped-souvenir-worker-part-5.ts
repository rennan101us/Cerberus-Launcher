import fs from "node:fs";
import type { AchievementSouvenirSyncCleanupResult, AchievementSouvenirSyncRetryResult, PendingAchievementSouvenir } from "@types";
import { HydraApi } from "../../hydra-api";
import { achievementsLogger } from "../../logger";
import { LocalSouvenirAssetStore, PendingGroupedSouvenirStore } from "../grouped-souvenir-store";
import { getAchievementSouvenirSyncStatusForOwner, prepareAchievementSouvenirForRetry } from "../grouped-souvenir-sync-status";
import { getCurrentOwner, EMPTY_SYNC_STATUS, publishAchievementSouvenirSyncStatus, getAchievementSouvenirSyncStatus } from "./grouped-souvenir-worker-part-1";
import { groupedSouvenirWorker } from "./grouped-souvenir-worker-part-4";

export const retryAchievementSouvenirSync =
  async (): Promise<AchievementSouvenirSyncRetryResult> => {
    achievementsLogger.info(
      "Manual grouped souvenir synchronization retry requested"
    );

    const ownerId = await getCurrentOwner();
    if (!ownerId) {
      return {
        status: EMPTY_SYNC_STATUS,
        attemptedCount: 0,
        syncedCount: 0,
        missingScreenshotCount: 0,
      };
    }

    await groupedSouvenirWorker.waitForIdle();

    const souvenirs = await PendingGroupedSouvenirStore.list();
    const initialStatus = getAchievementSouvenirSyncStatusForOwner(
      souvenirs,
      ownerId
    );
    let attemptedCount = 0;
    achievementsLogger.info(
      "Manual grouped souvenir synchronization retry started",
      initialStatus
    );

    try {
      let canResumeSubscription = false;
      if (
        souvenirs.some(
          (souvenir) =>
            souvenir.ownerId === ownerId && souvenir.status === "paused"
        )
      ) {
        const { getUserData } = await import("../../user/get-user-data");
        const user = await getUserData({
          allowCached: false,
          triggerSouvenirSync: false,
        });
        canResumeSubscription =
          user?.id === ownerId && HydraApi.hasActiveSubscription();
      }
      await groupedSouvenirWorker.serializeQueueChanges(async () => {
        const souvenirs = await PendingGroupedSouvenirStore.list();
        if ((await getCurrentOwner()) !== ownerId) return;
        for (const souvenir of souvenirs) {
          if (
            souvenir.ownerId !== ownerId ||
            souvenir.status === "terminal" ||
            (souvenir.status === "paused" && !canResumeSubscription)
          ) {
            continue;
          }

          attemptedCount += 1;
          await PendingGroupedSouvenirStore.put(
            prepareAchievementSouvenirForRetry({
              ...souvenir,
              status: "pending",
              pausedSubscriptionExpiresAt: undefined,
            })
          );
        }

        await publishAchievementSouvenirSyncStatus();
      });
      const runResult = await groupedSouvenirWorker.trigger();
      const status = await getAchievementSouvenirSyncStatus();
      achievementsLogger.info(
        "Manual grouped souvenir synchronization retry completed",
        status
      );
      return {
        status,
        attemptedCount,
        syncedCount: runResult.syncedCount,
        missingScreenshotCount: runResult.missingScreenshotCount,
      };
    } catch (error) {
      achievementsLogger.error(
        "Manual grouped souvenir synchronization retry failed",
        { initialStatus, error }
      );
      throw error;
    }
  };

export const cleanupAchievementSouvenirSync =
  async (): Promise<AchievementSouvenirSyncCleanupResult> => {
    achievementsLogger.info(
      "Grouped souvenir synchronization cleanup requested"
    );

    const ownerId = await getCurrentOwner();
    if (!ownerId) {
      return {
        status: EMPTY_SYNC_STATUS,
        deletedCount: 0,
        failedFilePaths: [],
      };
    }

    return groupedSouvenirWorker.serializeQueueChanges(async () => {
      groupedSouvenirWorker.stop();

      const souvenirs = await PendingGroupedSouvenirStore.list();
      const ownedSouvenirs = souvenirs.filter(
        (souvenir) => souvenir.ownerId === ownerId
      );
      const failedFilePaths: string[] = [];

      for (const souvenir of ownedSouvenirs) {
        try {
          await fs.promises.rm(souvenir.screenshotPath, { force: true });
        } catch (error) {
          failedFilePaths.push(souvenir.screenshotPath);
          achievementsLogger.error(
            "Failed to delete grouped souvenir screenshot during cleanup",
            { clientId: souvenir.clientId, error }
          );
        }

        await PendingGroupedSouvenirStore.delete(souvenir.clientId);
      }

      const status = await publishAchievementSouvenirSyncStatus();
      const result = {
        status,
        deletedCount: ownedSouvenirs.length,
        failedFilePaths,
      } satisfies AchievementSouvenirSyncCleanupResult;
      achievementsLogger.info(
        "Grouped souvenir synchronization cleanup completed",
        result
      );
      return result;
    });
  };

export const deleteLocalSouvenirAsset = async (souvenirId: string) => {
  const asset = await LocalSouvenirAssetStore.get(souvenirId).catch(() => null);
  if (!asset) return;

  await fs.promises.rm(asset.screenshotPath, { force: true });
  await LocalSouvenirAssetStore.delete(souvenirId);
};

export const deletePendingSouvenirs = (
  matches: (souvenir: PendingAchievementSouvenir) => boolean
) =>
  groupedSouvenirWorker.serializeQueueChanges(async () => {
    const pending = await PendingGroupedSouvenirStore.list();

    for (const souvenir of pending) {
      if (!matches(souvenir)) continue;
      await PendingGroupedSouvenirStore.delete(souvenir.clientId);
      await fs.promises
        .rm(souvenir.screenshotPath, { force: true })
        .catch((error) => {
          achievementsLogger.error(
            "Failed to delete cancelled grouped souvenir screenshot",
            { clientId: souvenir.clientId, error }
          );
        });
    }
  });

export const cancelPendingSouvenirsForGame = (gameKey: string) =>
  deletePendingSouvenirs((souvenir) => souvenir.gameKey === gameKey);

export const cancelPendingSouvenirsForShop = (shop: string) =>
  deletePendingSouvenirs((souvenir) => souvenir.gameKey.startsWith(`${shop}:`));

export const deleteLocalSouvenirAssetsForGame = async (gameKey: string) => {
  const assets = await LocalSouvenirAssetStore.list();

  for (const asset of assets) {
    if (asset.gameKey !== gameKey) continue;
    await deleteLocalSouvenirAsset(asset.souvenirId).catch((error) => {
      achievementsLogger.error(
        "Failed to delete local grouped souvenir asset during game reset",
        { souvenirId: asset.souvenirId, error }
      );
    });
  }
};

export const deleteLocalSouvenirAssetsForShop = async (shop: string) => {
  const assets = await LocalSouvenirAssetStore.list();

  for (const asset of assets) {
    if (!asset.gameKey.startsWith(`${shop}:`)) continue;
    await deleteLocalSouvenirAsset(asset.souvenirId).catch((error) => {
      achievementsLogger.error(
        "Failed to delete local grouped souvenir asset during integration reset",
        { souvenirId: asset.souvenirId, error }
      );
    });
  }
};
