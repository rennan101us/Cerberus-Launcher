import { gamesSublevel } from "@main/level";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { updateGameRecord } from "@main/services/game-record-updater";
import {
  AnkerGamesSourceService,
  compareGameVersions,
  isAnkerGamesUrl,
} from "@main/services/ankergames/ankergames-source-service";

export interface GameUpdateInfo {
  gameId: string;
  title: string;
  installedVersion: string | null;
  latestAvailableVersion: string;
  updateSourceUrl: string;
}

class GameUpdateCheckerImpl {
  public async checkGameForUpdate(gameId: string): Promise<GameUpdateInfo | null> {
    const game = await gamesSublevel.get(gameId).catch(() => null);
    if (!game || !game.updateSourceUrl || !isAnkerGamesUrl(game.updateSourceUrl)) {
      return null;
    }

    const { version, needsReauth } =
      await AnkerGamesSourceService.getLatestVersionForUrl(game.updateSourceUrl);

    if (needsReauth || !version) {
      return null;
    }

    const hasUpdate = game.installedVersion
      ? compareGameVersions(game.installedVersion, version) > 0
      : false;

    await updateGameRecord(gameId, {
      latestAvailableVersion: version,
      updateAvailable: hasUpdate,
      lastUpdateCheckAt: new Date().toISOString(),
    });

    if (!hasUpdate) return null;

    return {
      gameId,
      title: game.title,
      installedVersion: game.installedVersion ?? null,
      latestAvailableVersion: version,
      updateSourceUrl: game.updateSourceUrl,
    };
  }

  public async checkAllInstalledGames(): Promise<GameUpdateInfo[]> {
    const games = await gamesSublevel.values().all();
    const updates: GameUpdateInfo[] = [];

    for (const game of games) {
      if (game.isDeleted || !game.updateSourceUrl) continue;
      const gameId = `${game.shop}:${game.objectId}`;
      try {
        const info = await this.checkGameForUpdate(gameId);
        if (info) updates.push(info);
      } catch (err) {
        logger.warn(`[GameUpdateChecker] Failed checking ${gameId}:`, err);
      }
    }

    if (updates.length > 0 && WindowManager.mainWindow) {
      WindowManager.mainWindow.webContents.send(
        "on-game-updates-available",
        updates
      );
    }

    return updates;
  }
}

export const GameUpdateChecker = new GameUpdateCheckerImpl();
