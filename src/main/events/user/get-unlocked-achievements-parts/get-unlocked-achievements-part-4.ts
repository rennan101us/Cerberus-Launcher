import type { GameShop, UserAchievement } from "@types";
import { registerEvent } from "../../register-event";
import { AchievementWatcherManager } from "@main/services/achievements/achievement-watcher-manager";
import { UnlockedAchievementsCache } from "@main/services/achievements/unlocked-achievements-cache";
import { captureAchievementView } from "./get-unlocked-achievements-part-2";
import { getUnlockedAchievements } from "./get-unlocked-achievements-part-3";

export const syncAndGetUnlockedAchievements = (
  objectId: string,
  shop: GameShop
): Promise<UserAchievement[]> =>
  UnlockedAchievementsCache.load(
    shop,
    objectId,
    captureAchievementView(shop, objectId),
    () => AchievementWatcherManager.firstSyncWithRemoteIfNeeded(shop, objectId),
    () => getUnlockedAchievements(objectId, shop, false)
  );

export const getUnlockedAchievementsEvent = async (
  _event: Electron.IpcMainInvokeEvent,
  objectId: string,
  shop: GameShop
): Promise<UserAchievement[]> => {
  return syncAndGetUnlockedAchievements(objectId, shop);
};

registerEvent("getUnlockedAchievements", getUnlockedAchievementsEvent);
