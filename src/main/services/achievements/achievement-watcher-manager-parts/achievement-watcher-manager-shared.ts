import { parseAchievementFile } from "../parse-achievement-file";
import type { AchievementFile, Game, UserPreferences } from "@types";
import { achievementsLogger } from "../../logger";
import { db, gamesSublevel, levelKeys } from "@main/level";
import { Wine } from "../../wine";
import { AchievementMemoryStore } from "../achievement-memory-store";
import { readRpcs3TrophyUnlocks } from "../../emulators/rpcs3-trophy-sources";

export const readEmulatorTrophyUnlocks = (game: Game) =>
  readRpcs3TrophyUnlocks(game).catch((error) => {
    achievementsLogger.error(
      "Failed to read emulator trophies",
      game.objectId,
      error
    );
    return [];
  });

export const fileStats: Map<string, number> = new Map();

export const fltFiles: Map<string, Set<string>> = new Map();

export const getEnableSteamAchievements = async () => {
  const userPreferences = await db.get<string, UserPreferences | null>(
    levelKeys.userPreferences,
    {
      valueEncoding: "json",
    }
  );

  return userPreferences?.enableSteamAchievements ?? false;
};

export const getWatchedGames = async (onlyWithWinePrefix = false) => {
  const games = await gamesSublevel
    .values()
    .all()
    .then((games) => games.filter((game) => !game.isDeleted));

  if (!onlyWithWinePrefix) return games;

  return games.filter(
    (game) => !!Wine.getEffectivePrefixPath(game.winePrefixPath, game.objectId)
  );
};

export const hasUnmergedUnlocks = (game: Game, files: AchievementFile[]) => {
  const mergedNames = new Set(
    (
      AchievementMemoryStore.get(game.shop, game.objectId)
        ?.unlockedAchievements ?? []
    ).map((achievement) => achievement.name.toUpperCase())
  );

  return files.some((file) =>
    parseAchievementFile(file.filePath, file.type).some(
      (achievement) => !mergedNames.has(achievement.name.toUpperCase())
    )
  );
};

export const BATCH_SYNC_CONCURRENCY = 4;
