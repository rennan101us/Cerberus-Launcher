import { achievementSyncWorker } from "../achievement-sync-worker";
import { parseAchievementFile } from "../parse-achievement-file";
import { mergeAchievements } from "../merge-achievements";
import fs from "node:fs";
import { findAllAchievementFiles } from "../find-achievement-files";
import { collectGameAchievementFiles } from "../collect-game-achievement-files";
import { findNestedAchievementFiles } from "../find-nested-achievement-files";
import type { AchievementFile, Game, GameShop, UnlockedAchievement } from "@types";
import { achievementsLogger } from "../../logger";
import { trackAchievementBatchGame } from "../achievement-batch-games";
import { gamesSublevel, levelKeys } from "@main/level";
import { AchievementMemoryStore } from "../achievement-memory-store";
import { UnlockedAchievementsCache } from "../unlocked-achievements-cache";
import { CombinedAchievementsRequests } from "../combined-achievements-requests";
import { readEmulatorTrophyUnlocks, fileStats, fltFiles, getEnableSteamAchievements, getWatchedGames } from "./achievement-watcher-manager-shared";

export class AchievementWatcherManagerLayer1 {
  protected static _hasFinishedPreSearch = false;

  protected static batchDepth = 0;

  protected static hasPendingBatchSync = false;

  protected static readonly batchNotificationCounts = new Map<string, number>();

  protected static readonly batchGames = new Map<
    string,
    { shop: GameShop; objectId: string }
  >();

  public static readonly alreadySyncedGames: Map<string, boolean> = new Map();

  public static get hasFinishedPreSearch() {
    return this._hasFinishedPreSearch;
  }

  public static get isBatching() {
    return this.batchDepth > 0;
  }

  public static trackBatchGame(shop: GameShop, objectId: string) {
    const gameKey = levelKeys.game(shop, objectId);
    this.batchGames.set(gameKey, { shop, objectId });
    trackAchievementBatchGame(gameKey);
  }

  public static resetSessionState() {
    achievementSyncWorker.stop();
    void achievementSyncWorker.trigger();
    this.alreadySyncedGames.clear();
    AchievementMemoryStore.clear();
    UnlockedAchievementsCache.clear();
    CombinedAchievementsRequests.clear();
  }

  public static forgetAchievementFiles(gameKey: string, filePaths: string[]) {
    this.alreadySyncedGames.delete(gameKey);

    for (const filePath of filePaths) {
      fileStats.delete(filePath);
      fltFiles.delete(filePath);
    }
  }

  protected static async getGameAchievementFiles(gameKeys?: Set<string>) {
    const games = (await getWatchedGames()).filter(
      (game) =>
        !gameKeys || gameKeys.has(levelKeys.game(game.shop, game.objectId))
    );

    const includeSteamCache = await getEnableSteamAchievements();

    const isWindows = process.platform === "win32";

    const staticFilesByObjectId = isWindows
      ? findAllAchievementFiles()
      : undefined;

    const nestedFilesByObjectId = isWindows
      ? await findNestedAchievementFiles()
      : undefined;

    return Promise.all(
      games.map(async (game) => ({
        game,
        achievementFiles: await collectGameAchievementFiles(game, {
          includeSteamCache,
          staticFilesByObjectId,
          nestedFilesByObjectId,
          awaitGameDirectoryLocations: true,
        }),
      }))
    );
  }

  protected static async persistReportedAchievementCount(
    game: Game,
    unlockedAchievementCount: number
  ) {
    const gameKey = levelKeys.game(game.shop, game.objectId);
    const currentGame = await gamesSublevel.get(gameKey).catch(() => null);

    if (
      !currentGame ||
      currentGame.reportedUnlockedAchievementCount === unlockedAchievementCount
    ) {
      return;
    }

    await gamesSublevel
      .put(gameKey, {
        ...currentGame,
        reportedUnlockedAchievementCount: unlockedAchievementCount,
      })
      .catch((err) =>
        achievementsLogger.error(
          "Failed to persist reported achievement count",
          game.objectId,
          game.title,
          err
        )
      );
  }

  protected static async preProcessGameAchievementFiles(
    game: Game,
    gameAchievementFiles: AchievementFile[]
  ) {
    const unlockedAchievements: UnlockedAchievement[] = [];
    for (const achievementFile of gameAchievementFiles) {
      const parsedAchievements = parseAchievementFile(
        achievementFile.filePath,
        achievementFile.type
      );

      try {
        const currentStat = fs.statSync(achievementFile.filePath);
        fileStats.set(achievementFile.filePath, currentStat.mtimeMs);
      } catch {
        fileStats.set(achievementFile.filePath, -1);
      }

      if (parsedAchievements.length) {
        unlockedAchievements.push(...parsedAchievements);

        achievementsLogger.log(
          "Achievement file for",
          game.title,
          achievementFile.filePath,
          parsedAchievements
        );
      }
    }

    unlockedAchievements.push(...(await readEmulatorTrophyUnlocks(game)));

    if (!unlockedAchievements.length) {
      return { newAchievements: 0, isRemoteBehind: false };
    }

    await mergeAchievements(game, unlockedAchievements, false);

    const mergedAchievementCount =
      AchievementMemoryStore.get(game.shop, game.objectId)?.unlockedAchievements
        .length ?? 0;

    const remoteAchievementCount = game.unlockedAchievementCount ?? 0;
    const alreadyReportedCount = Math.max(
      remoteAchievementCount,
      game.reportedUnlockedAchievementCount ?? 0
    );

    await this.persistReportedAchievementCount(game, mergedAchievementCount);

    return {
      newAchievements: Math.max(
        0,
        mergedAchievementCount - alreadyReportedCount
      ),
      isRemoteBehind: mergedAchievementCount > remoteAchievementCount,
    };
  }

  public static async firstSyncWithRemoteIfNeeded(
    shop: GameShop,
    objectId: string
  ) {
    const gameKey = levelKeys.game(shop, objectId);
    if (this.alreadySyncedGames.has(gameKey)) return;
    this.alreadySyncedGames.set(gameKey, true);

    try {
      const game = await gamesSublevel.get(gameKey);
      if (!game || game.isDeleted) return;

      const files = await this.getGameAchievementFiles(new Set([gameKey]));
      for (const entry of files) {
        if (entry.achievementFiles.length === 0) continue;
        await this.preProcessGameAchievementFiles(
          entry.game,
          entry.achievementFiles
        );
      }
    } catch (err) {
      achievementsLogger.error(
        "Failed to sync local achievement files for game",
        shop,
        objectId,
        err
      );
    }
  }

  public static async syncGameAchievementFiles(
    shop: GameShop,
    objectId: string
  ) {
    this.alreadySyncedGames.delete(levelKeys.game(shop, objectId));

    return this.firstSyncWithRemoteIfNeeded(shop, objectId);
  }

  protected static addToBatchNotification(
    gameKey: string,
    newAchievements: number
  ) {
    this.batchNotificationCounts.set(
      gameKey,
      Math.max(this.batchNotificationCounts.get(gameKey) ?? 0, newAchievements)
    );
  }

  protected static takeBatchNotification() {
    const counts = [...this.batchNotificationCounts.values()];
    this.batchNotificationCounts.clear();

    return {
      totalNewGamesWithAchievements: counts.length,
      totalNewAchievements: counts.reduce((total, count) => total + count, 0),
    };
  }
}
