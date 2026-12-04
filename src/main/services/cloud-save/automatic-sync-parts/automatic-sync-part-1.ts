import type { CloudSaveAutomaticSyncEvent, CloudSaveAutomaticSyncTrigger, GameShop } from "@types";
import { getCloudSaveEmulatorProvider, getDiscCloudSaveEmulatorProvider, hasCloudSaveDisc, isCloudSaveV2Eligible } from "@shared";
import { getEmulatorDiscIdentityStatus } from "../emulator-disc-identity.js";
import { HydraApi } from "../../hydra-api";
import { logger } from "../../logger";
import { WindowManager } from "../../window-manager";
import { getCloudSaveAutomaticSyncEnabled } from "../automatic-sync-settings";
import { canAccessCloudSaves } from "../cloud-save-access";
import { getCloudSaveGameContext } from "../cloud-save-game-context";
import { getCloudSaveGameRecord } from "../recompilation-cloud-save";
import { CloudSaveOperationCoordinator } from "../operation-coordinator";
import { type AutomaticCloudSaveSyncOutcome } from "../automatic-sync-outcome";
import { isCloudSaveDeletionPending } from "../pending-deletion";

export const automaticSyncCoordinator =
  new CloudSaveOperationCoordinator<AutomaticCloudSaveSyncOutcome>();

export const gameKey = (objectId: string, shop: GameShop) =>
  JSON.stringify([shop, objectId]);

export const isPendingDeletionBlockingAutomaticSync = async (
  objectId: string,
  shop: GameShop,
  trigger?: CloudSaveAutomaticSyncTrigger
) =>
  isCloudSaveDeletionPending(objectId, shop).catch((error: unknown) => {
    logger.error("[Cloud Save] Failed to inspect pending deletion", {
      shop,
      objectId,
      trigger,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return true;
  });

export const canRunAutomaticCloudSaveSync = async (
  objectId: string,
  shop: GameShop
) => {
  if (
    !canAccessCloudSaves(
      HydraApi.isLoggedIn(),
      HydraApi.hasActiveSubscription()
    ) ||
    (await isPendingDeletionBlockingAutomaticSync(objectId, shop)) ||
    !(await getCloudSaveAutomaticSyncEnabled(objectId, shop))
  ) {
    return false;
  }

  const game = await getCloudSaveGameRecord(shop, objectId).catch(() => null);
  if (!game || !isCloudSaveV2Eligible(shop, game.platform, objectId)) {
    return false;
  }
  if (shop === "steam" || shop === "epic") return Boolean(game.executablePath);
  const discProvider = getDiscCloudSaveEmulatorProvider(shop, game.platform);
  if (discProvider && !hasCloudSaveDisc(game)) return false;
  if (getCloudSaveEmulatorProvider(shop, game.platform) === "retroarch") {
    const { getSelectedRetroArchRom } = await import("../retroarch-save-provider");
    if (!(await getSelectedRetroArchRom(game))) return false;
  }
  const context = await getCloudSaveGameContext(objectId, shop).catch(
    () => null
  );
  if (!context?.pathContext.executablePath) return false;
  if (discProvider) {
    return (await getEmulatorDiscIdentityStatus(game))?.status === "ready";
  }
  return true;
};

export const emitAutomaticSyncEvent = (event: CloudSaveAutomaticSyncEvent) => {
  WindowManager.sendToAppWindows("on-cloud-save-automatic-sync", event);
};
