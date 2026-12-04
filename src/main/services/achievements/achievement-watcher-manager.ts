import { parseAchievementFile } from "./parse-achievement-file";
import { mergeAchievements } from "./merge-achievements";
import fs from "node:fs";
import type { Game, UnlockedAchievement, UserPreferences } from "@types";
import { achievementsLogger } from "../logger";
import { hasTouchedAchievementBatchGames, setAchievementBatchActive, takeTouchedAchievementBatchGames } from "./achievement-batch-games";
import { publishCombinedNewAchievementNotification } from "../notifications";
import { db, gamesSublevel, levelKeys } from "@main/level";
import { achievementNotificationPresenter } from "../achievement-notification-presenter-electron";
import { AchievementWatcherManagerLayer1 } from "./achievement-watcher-manager-parts/achievement-watcher-manager-layer-1";
import { fileStats, hasUnmergedUnlocks, BATCH_SYNC_CONCURRENCY } from "./achievement-watcher-manager-parts/achievement-watcher-manager-shared";
export * from "./achievement-watcher-manager-parts/achievement-watcher-manager-shared";

export class AchievementWatcherManager extends AchievementWatcherManagerLayer1 {
  protected static async notifyCombinedAchievementsUnlocked(
    totalNewGamesWithAchievements: number,
    totalNewAchievements: number
  ) {
    const userPreferences = await db.get<string, UserPreferences>(
      levelKeys.userPreferences,
      {
        valueEncoding: "json",
      }
    );

    const shouldUseCustomNotification =
      userPreferences.achievementNotificationsEnabled !== false &&
      userPreferences.achievementCustomNotificationsEnabled !== false;

    if (shouldUseCustomNotification) {
      achievementNotificationPresenter.enqueueCombined(
        userPreferences.achievementCustomNotificationPosition ?? "top-left",
        totalNewGamesWithAchievements,
        totalNewAchievements,
        () =>
          publishCombinedNewAchievementNotification(
            totalNewAchievements,
            totalNewGamesWithAchievements
          )
      );
    } else {
      publishCombinedNewAchievementNotification(
        totalNewAchievements,
        totalNewGamesWithAchievements
      );
    }
  }

  protected static async notifyBatchAchievements({
    totalNewGamesWithAchievements,
    totalNewAchievements,
  }: ReturnType<typeof this.takeBatchNotification>) {
    if (totalNewAchievements > 0) {
      await this.notifyCombinedAchievementsUnlocked(
        totalNewGamesWithAchievements,
        totalNewAchievements
      );
    }
  }

  protected static async uploadPreSearchAchievements(
    gamesWithNewAchievements: { game: Game }[]
  ) {
    for (const { game } of gamesWithNewAchievements) {
      if (!game.remoteId) continue;

      await mergeAchievements(game, [], false).catch((err) =>
        achievementsLogger.error(
          "Failed to upload achievements found on startup",
          game.objectId,
          game.title,
          err
        )
      );
    }
  }

  protected static async syncUnseenAchievementFiles() {
    const touchedGameKeys = takeTouchedAchievementBatchGames();
    if (touchedGameKeys.size === 0) return;

    const pendingGames = (
      await this.getGameAchievementFiles(touchedGameKeys)
    ).filter(({ game, achievementFiles }) =>
      hasUnmergedUnlocks(game, achievementFiles)
    );
    if (pendingGames.length === 0) return;

    const results = await Promise.all(
      pendingGames.map(({ game, achievementFiles }) =>
        this.preProcessGameAchievementFiles(game, achievementFiles)
      )
    );

    await this.uploadPreSearchAchievements(
      pendingGames.filter((_, index) => results[index].isRemoteBehind)
    );

    let totalNewAchievements = 0;

    pendingGames.forEach(({ game }, index) => {
      const { newAchievements } = results[index];
      if (newAchievements <= 0) return;

      totalNewAchievements += newAchievements;
      this.addToBatchNotification(
        levelKeys.game(game.shop, game.objectId),
        newAchievements
      );
    });

    achievementsLogger.log(
      "Batch achievements synced",
      pendingGames.length,
      "games,",
      totalNewAchievements,
      "new achievements"
    );
  }

  protected static async syncBatchGames() {
    const games = [...this.batchGames.values()];
    this.batchGames.clear();

    for (let index = 0; index < games.length; index += BATCH_SYNC_CONCURRENCY) {
      await Promise.all(
        games
          .slice(index, index + BATCH_SYNC_CONCURRENCY)
          .map(({ shop, objectId }) =>
            this.firstSyncWithRemoteIfNeeded(shop, objectId).catch((err) =>
              achievementsLogger.error(
                "Error syncing batch game achievements",
                objectId,
                err
              )
            )
          )
      );
    }
  }

  public static async runBatch<T>(task: () => Promise<T>): Promise<T> {
    this.batchDepth += 1;
    setAchievementBatchActive(true);

    try {
      return await task();
    } finally {
      if (this.batchDepth > 1) {
        this.hasPendingBatchSync = true;
        this.batchDepth -= 1;
      } else {
        do {
          this.hasPendingBatchSync = false;
          await this.syncUnseenAchievementFiles().catch((err) =>
            achievementsLogger.error("Error syncing batch achievements", err)
          );
          await this.syncBatchGames();
        } while (
          this.hasPendingBatchSync ||
          this.batchGames.size > 0 ||
          hasTouchedAchievementBatchGames()
        );

        const batchNotification = this.takeBatchNotification();
        this.batchDepth -= 1;
        setAchievementBatchActive(false);

        await this.notifyBatchAchievements(batchNotification).catch((err) =>
          achievementsLogger.error("Error notifying batch achievements", err)
        );
      }
    }
  }

  protected static async watchLiveModifiedAchievementFiles() {
    const allGames = await gamesSublevel.values().all();
    const candidateKeys = new Set(
      allGames
        .filter((game) => !game.isDeleted)
        .map((game) => levelKeys.game(game.shop, game.objectId))
    );
    if (candidateKeys.size === 0) return;

    const entries = await this.getGameAchievementFiles(candidateKeys);
    for (const { game, achievementFiles } of entries) {
      let hasChangedFile = false;
      const unlocked: UnlockedAchievement[] = [];

      for (const file of achievementFiles) {
        try {
          const stat = fs.statSync(file.filePath);
          const prevMtime = fileStats.get(file.filePath);
          if (prevMtime !== undefined && stat.mtimeMs === prevMtime) {
            continue;
          }
          fileStats.set(file.filePath, stat.mtimeMs);
          if (prevMtime !== undefined) {
            hasChangedFile = true;
          }
          const parsed = parseAchievementFile(file.filePath, file.type);
          if (parsed.length) unlocked.push(...parsed);
        } catch {
          // ignore inaccessible file
        }
      }

      if (hasChangedFile && unlocked.length > 0) {
        await mergeAchievements(game, unlocked, true);
      }
    }
  }

  public static watchAchievements() {
    if (!this._hasFinishedPreSearch) return;

    void this.syncUnseenAchievementFiles().catch((err) => {
      achievementsLogger.error("Error watching achievements:", err);
    });

    void this.watchLiveModifiedAchievementFiles().catch((err) => {
      achievementsLogger.error("Error watching live achievements:", err);
    });
  }

  public static async preSearchAchievements() {
    try {
      const allGames = await gamesSublevel.values().all();
      const activeGameKeys = new Set(
        allGames
          .filter((game) => !game.isDeleted)
          .map((game) => levelKeys.game(game.shop, game.objectId))
      );

      if (activeGameKeys.size > 0) {
        const entries = await this.getGameAchievementFiles(activeGameKeys);
        for (const { game, achievementFiles } of entries) {
          if (achievementFiles.length === 0) continue;
          await this.preProcessGameAchievementFiles(game, achievementFiles);
        }
      }
    } catch (err) {
      achievementsLogger.error("Failed to pre-search local achievements:", err);
    } finally {
      this._hasFinishedPreSearch = true;
    }
  }
}
