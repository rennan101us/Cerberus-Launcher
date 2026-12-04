import { levelKeys } from "@main/level";
import { updateGameRecord } from "../../game-record-updater";
import { steamSyncLogger } from "../../logger";
import { WindowManager } from "../../window-manager";
import type { SteamSyncFinishedPayload } from "@types";
import { isSkippedSteamLibraryTitle, parseSteamSourceLibrary } from "../steam-source-payload";
import { isSteamPrivateProfilePayload, isSteamSourceLibraryFatal } from "../steam-source-retry";
import { SteamPrivateProfileError, SteamSessionRequiredError, SteamWebApiHttpError } from "../steam-sync-errors";
import type { SteamWebApiToken } from "../steam-store-session-config";
import { mergePersistedAchievementTotals } from "../../achievements/achievement-memory-store";
import { fetchSteamOwnedGames } from "../steam-web-api";
import { SteamSyncOrchestratorLayer1 } from "./steam-sync-orchestrator-layer-1";
import { fetchWithRetry } from "./steam-sync-orchestrator-shared";

export class SteamSyncOrchestratorLayer2 extends SteamSyncOrchestratorLayer1 {
  protected async fetchLibrary(token: SteamWebApiToken, signal: AbortSignal) {
    steamSyncLogger.log("GET Steam GetOwnedGames");

    try {
      const response = await fetchWithRetry(
        "library",
        () => fetchSteamOwnedGames(token, signal),
        signal
      );

      if (response != null && typeof response !== "object") {
        steamSyncLogger.log(
          "Unexpected Steam library payload",
          typeof response
        );
      }

      if (isSteamPrivateProfilePayload(response)) {
        throw new SteamPrivateProfileError();
      }

      const ownedGames = parseSteamSourceLibrary(response);
      const mergedGames = await this.mergeFamilyLibrary(
        ownedGames,
        token,
        signal
      );
      const games = mergedGames.filter(
        (game) => !isSkippedSteamLibraryTitle(game.name)
      );
      steamSyncLogger.log(
        "Library games found",
        games.length,
        "skipped titles",
        mergedGames.length - games.length
      );
      return games;
    } catch (error) {
      if (
        error instanceof SteamWebApiHttpError &&
        (error.status === 401 || error.status === 403)
      ) {
        throw new SteamSessionRequiredError();
      }

      if (isSteamSourceLibraryFatal(error)) {
        steamSyncLogger.error("Steam library is private");
        throw new SteamPrivateProfileError();
      }

      throw error;
    }
  }

  protected async persistLocalAchievementCounts(
    steamAppId: string,
    schemaCount: number,
    unlockedCount: number
  ) {
    const gameKey = levelKeys.game("steam", steamAppId);
    await updateGameRecord(gameKey, (localGame) =>
      mergePersistedAchievementTotals("steam", steamAppId, localGame, {
        achievementCount: schemaCount,
        unlockedAchievementCount: unlockedCount,
      })
    );
  }

  protected emitFinished(payload: SteamSyncFinishedPayload) {
    if (this.hasEmittedFinished) return;

    this.hasEmittedFinished = true;
    WindowManager.sendToAppWindows("on-steam-sync-finished", payload);
  }
}
