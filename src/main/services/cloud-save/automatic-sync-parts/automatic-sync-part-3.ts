import type { CloudSaveAutomaticSyncTrigger, GameShop, SyncGameCloudSaveResult } from "@types";
import { HydraApi } from "../../hydra-api";
import { logger } from "../../logger";
import { canAccessCloudSaves } from "../cloud-save-access";
import { getCloudSaveGameContext } from "../cloud-save-game-context";
import { canUploadCloudSaveAfterLaunch, consumeCloudSaveLaunchGuard } from "../launch-guard";
import { runAutomaticCloudSaveSyncDetailed } from "./automatic-sync-part-2";

export const runAutomaticCloudSaveSync = async (
  objectId: string,
  shop: GameShop,
  trigger: CloudSaveAutomaticSyncTrigger,
  suppliedContext?: Awaited<ReturnType<typeof getCloudSaveGameContext>>,
  expectedRemoteHash?: string | null
): Promise<SyncGameCloudSaveResult | null> =>
  (
    await runAutomaticCloudSaveSyncDetailed(
      objectId,
      shop,
      trigger,
      suppliedContext,
      expectedRemoteHash
    )
  ).result;

export const runAutomaticCloudSavePostExit = async (
  objectId: string,
  shop: GameShop
): Promise<SyncGameCloudSaveResult | null> => {
  const guard = consumeCloudSaveLaunchGuard(objectId, shop);
  if (
    !canAccessCloudSaves(
      HydraApi.isLoggedIn(),
      HydraApi.hasActiveSubscription()
    )
  ) {
    return null;
  }
  if (!guard?.uploadAllowed) {
    logger.warn("[Cloud Save] Post-exit upload blocked by launch guard", {
      shop,
      objectId,
      reason: guard ? "pre_launch_not_safe" : "missing_launch_guard",
    });
    return null;
  }

  const context = await getCloudSaveGameContext(objectId, shop).catch(
    (error: unknown) => {
      logger.error("[Cloud Save] Failed to verify post-exit environment", {
        shop,
        objectId,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      return null;
    }
  );
  if (
    !context ||
    !canUploadCloudSaveAfterLaunch(guard, context.environmentId)
  ) {
    logger.warn(
      "[Cloud Save] Post-exit upload blocked after environment change",
      {
        shop,
        objectId,
      }
    );
    return null;
  }

  return runAutomaticCloudSaveSync(
    objectId,
    shop,
    "post-exit",
    context,
    guard.baseRemoteHash
  );
};
