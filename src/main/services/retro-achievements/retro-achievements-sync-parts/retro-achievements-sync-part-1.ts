import type { GameShop, SteamAchievement, UnlockedAchievement, UserAchievement } from "@types";
import { db, gamesShopCacheSublevel, levelKeys } from "@main/level";
import { HydraApi } from "../../hydra-api";
import { AchievementMemoryStore } from "../../achievements/achievement-memory-store";
import { getAchievementSouvenirs } from "../../achievements/get-achievement-souvenirs";

export const toMillis = (date?: string) => {
  if (!date) return null;
  const time = new Date(`${date.replace(" ", "T")}Z`).getTime();
  return Number.isNaN(time) ? null : time;
};

export const sortAchievements = (a: UserAchievement, b: UserAchievement) => {
  if (a.unlocked && !b.unlocked) return -1;
  if (!a.unlocked && b.unlocked) return 1;
  if (a.unlocked && b.unlocked) {
    return b.unlockTime! - a.unlockTime!;
  }
  return Number(a.hidden) - Number(b.hidden);
};

export const buildRetroAchievement = (
  achievementData: SteamAchievement,
  unlockedByName: Map<string, UnlockedAchievement>,
  souvenirs: Map<string, string>
): UserAchievement => {
  const unlocked = unlockedByName.get(achievementData.name.toUpperCase());

  return {
    ...achievementData,
    unlocked: Boolean(unlocked),
    unlockTime: unlocked?.unlockTime ?? null,
    hardcoreUnlockTime: unlocked?.hardcoreUnlockTime ?? null,
    imageUrl: unlocked
      ? (souvenirs.get(achievementData.name.toUpperCase()) ?? null)
      : null,
    source: "retroachievements" as const,
  };
};

export const buildAchievementsFromCache = async (
  objectId: string,
  shop: GameShop
): Promise<UserAchievement[]> => {
  const cached = AchievementMemoryStore.get(shop, objectId);

  if (!cached) return [];

  const unlockedByName = new Map<string, UnlockedAchievement>();
  for (const unlocked of cached.unlockedAchievements ?? []) {
    unlockedByName.set(unlocked.name.toUpperCase(), unlocked);
  }

  const souvenirs = await getAchievementSouvenirs(objectId, shop);

  return (cached.achievements ?? [])
    .map((achievementData) =>
      buildRetroAchievement(achievementData, unlockedByName, souvenirs)
    )
    .sort(sortAchievements);
};

export const resolveRetroAchievementsGameId = async (
  objectId: string,
  shop: GameShop,
  retroAchievementsGameId?: number
) => {
  if (typeof retroAchievementsGameId === "number") {
    return retroAchievementsGameId;
  }

  const language = await db
    .get<string, string>(levelKeys.language, {
      valueEncoding: "utf8",
    })
    .then((value) => value || "en")
    .catch(() => "en");

  const cachedShopDetails = await gamesShopCacheSublevel
    .get(levelKeys.gameShopCacheItem(shop, objectId, language))
    .catch(() => null);

  if (typeof cachedShopDetails?.retroAchievementsGameId === "number") {
    return cachedShopDetails.retroAchievementsGameId;
  }

  const cachedEntries = await gamesShopCacheSublevel.iterator().all();
  for (const [key, details] of cachedEntries) {
    if (
      key.startsWith(`${shop}:${objectId}:`) &&
      typeof details?.retroAchievementsGameId === "number"
    ) {
      return details.retroAchievementsGameId;
    }
  }

  const game = await HydraApi.get<{
    retroAchievementsGameId: number | null;
  } | null>(`/games/${shop}/${objectId}`, null, { needsAuth: false }).catch(
    () => null
  );

  return game?.retroAchievementsGameId ?? null;
};

export interface SyncRetroAchievementsParams {
  objectId: string;
  shop: GameShop;
  retroAchievementsGameId?: number;
}

export type RetroAchievementsSyncStatus =
  | "success"
  | "missing_credentials"
  | "no_mapping"
  | "catalogue_unavailable"
  | "progress_unavailable";

export interface RetroAchievementsSyncResult {
  achievements: UserAchievement[];
  didChange: boolean;
  status: RetroAchievementsSyncStatus;
}

export const buildRetroAchievementsView = (
  catalogue: SteamAchievement[],
  unlockedByName: Map<string, UnlockedAchievement>,
  souvenirs: Map<string, string>
) => {
  return catalogue
    .map((achievementData) =>
      buildRetroAchievement(achievementData, unlockedByName, souvenirs)
    )
    .sort(sortAchievements);
};
