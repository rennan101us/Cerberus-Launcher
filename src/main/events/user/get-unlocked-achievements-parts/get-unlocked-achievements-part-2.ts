import { HydraApi } from "@main/services/hydra-api";
import { achievementSyncCoordinator } from "@main/services/achievements/achievement-sync-coordinator";
import type { GameShop } from "@types";
import { levelKeys } from "@main/level";

export const indexByUpperCaseName = <T extends { name: string }>(items: T[]) => {
  const byName = new Map<string, T>();
  for (const item of items) {
    const key = item.name.toUpperCase();
    if (!byName.has(key)) byName.set(key, item);
  }
  return byName;
};

export const captureAchievementView = (shop: GameShop, objectId: string) => {
  const context = HydraApi.getAuthContext();
  return achievementSyncCoordinator.captureCurrent(
    levelKeys.game(shop, objectId),
    () =>
      context
        ? HydraApi.isAuthContextCurrent(context)
        : HydraApi.getAuthContext() === null
  );
};
