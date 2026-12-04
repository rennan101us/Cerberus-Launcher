import type { SteamAchievement, UnlockedAchievement, UserPreferences } from "@types";
import { UserNotLoggedInError } from "@shared";
import { db, levelKeys } from "@main/level";
import { HydraApi } from "../../hydra-api";
import { logger } from "../../logger";
import { getGameAchievementData } from "../../achievements/get-game-achievement-data";
import { RetroAchievementsClient, type RetroAchievementsGameInfoAndUserProgress } from "../retro-achievements-client";
import { AchievementMemoryStore } from "../../achievements/achievement-memory-store";
import { UnlockedAchievementsCache } from "../../achievements/unlocked-achievements-cache";
import { AchievementSouvenirStore } from "../../achievements/achievement-souvenir-store";
import { getAchievementSouvenirs } from "../../achievements/get-achievement-souvenirs";
import { buildAchievementsFromCache, resolveRetroAchievementsGameId, toMillis, buildRetroAchievementsView } from "./retro-achievements-sync-part-1";
import type { SyncRetroAchievementsParams, RetroAchievementsSyncResult } from "./retro-achievements-sync-part-1";

export const syncRetroAchievements = async ({
  objectId,
  shop,
  retroAchievementsGameId,
}: SyncRetroAchievementsParams): Promise<RetroAchievementsSyncResult> => {
  const userPreferences = await db.get<string, UserPreferences | null>(
    levelKeys.userPreferences,
    { valueEncoding: "json" }
  );

  const webApiKey = userPreferences?.retroAchievementsWebApiKey;
  const username = userPreferences?.retroAchievementsUsername;

  if (!webApiKey || !username) {
    return {
      achievements: await buildAchievementsFromCache(objectId, shop),
      didChange: false,
      status: "missing_credentials",
    };
  }

  const gameId = await resolveRetroAchievementsGameId(
    objectId,
    shop,
    retroAchievementsGameId
  );

  if (!gameId) {
    return {
      achievements: await buildAchievementsFromCache(objectId, shop),
      didChange: false,
      status: "no_mapping",
    };
  }

  let catalogue: SteamAchievement[];
  let catalogueStatus: RetroAchievementsSyncResult["status"] = "success";
  try {
    catalogue = await getGameAchievementData(objectId, shop, false);
  } catch (err) {
    logger.error("Failed to fetch RetroAchievements catalogue", err);
    return {
      achievements: await buildAchievementsFromCache(objectId, shop),
      didChange: false,
      status: "catalogue_unavailable",
    };
  }

  if (catalogue.length === 0) {
    const cachedAchievements = AchievementMemoryStore.get(shop, objectId);
    if ((cachedAchievements?.achievements?.length ?? 0) === 0) {
      catalogueStatus = "catalogue_unavailable";
    }
  }

  let data: RetroAchievementsGameInfoAndUserProgress;
  try {
    data = await RetroAchievementsClient.getGameInfoAndUserProgress({
      username,
      webApiKey,
      raGameId: gameId,
    });
  } catch (err) {
    logger.error("Failed to fetch RetroAchievements progress", err);
    return {
      achievements: await buildAchievementsFromCache(objectId, shop),
      didChange: false,
      status: "progress_unavailable",
    };
  }

  const remoteAchievements = Object.values(data.Achievements ?? {});

  const cachedAchievements = AchievementMemoryStore.get(shop, objectId);
  const unlockedByName = new Map<string, UnlockedAchievement>();
  for (const unlocked of cachedAchievements?.unlockedAchievements ?? []) {
    unlockedByName.set(unlocked.name.toUpperCase(), unlocked);
  }

  let newUnlockCount = 0;
  let didChange = false;

  for (const achievement of remoteAchievements) {
    const name = String(achievement.ID);
    const key = name.toUpperCase();
    const unlockTime = toMillis(
      achievement.DateEarned ?? achievement.DateEarnedHardcore
    );
    const hardcoreUnlockTime = toMillis(achievement.DateEarnedHardcore);
    const existing = unlockedByName.get(key);

    if (unlockTime != null && !existing) {
      unlockedByName.set(key, { name, unlockTime, hardcoreUnlockTime });
      newUnlockCount += 1;
      didChange = true;
      continue;
    }

    if (!existing) continue;

    if (existing.unlockTime !== unlockTime && unlockTime != null) {
      unlockedByName.set(key, {
        ...existing,
        unlockTime,
      });
      didChange = true;
    }

    if (
      hardcoreUnlockTime != null &&
      unlockedByName.get(key)?.hardcoreUnlockTime !== hardcoreUnlockTime
    ) {
      unlockedByName.set(key, {
        ...unlockedByName.get(key)!,
        hardcoreUnlockTime,
      });
      didChange = true;
    }
  }

  AchievementSouvenirStore.invalidate(shop, objectId);

  const souvenirs = await getAchievementSouvenirs(objectId, shop);
  const achievements = buildRetroAchievementsView(
    catalogue,
    unlockedByName,
    souvenirs
  );

  AchievementMemoryStore.set(shop, objectId, {
    achievements: catalogue,
    unlockedAchievements: Array.from(unlockedByName.values()),
    language: cachedAchievements?.language,
    catalogueValidator: cachedAchievements?.catalogueValidator,
  });
  UnlockedAchievementsCache.invalidate(shop, objectId);

  logger.info("RetroAchievements progress fetched", {
    objectId,
    shop,
    gameId,
    remoteCount: remoteAchievements.length,
    newUnlockCount,
  });

  if (newUnlockCount > 0) {
    HydraApi.post(
      `/profile/games/${shop}/${objectId}/retroachievements/sync`
    ).catch((err) => {
      if (err instanceof UserNotLoggedInError) return;

      logger.error("Failed to enqueue RetroAchievements sync", err);
    });
  }

  return {
    achievements,
    didChange,
    status: catalogueStatus,
  };
};
