import { steamSyncLogger } from "../../logger";
import type { SteamSourceAchievement, SteamSourceLibraryGame } from "@types";
import { parseSteamSourceAchievements } from "../steam-source-payload";
import { getSteamSourceHttpStatus, isSteamSourceAchievementSkippable, isSteamRateLimitStatus } from "../steam-source-retry";
import { SteamRateLimitedError, SteamSessionRequiredError, SteamSyncRunNotPendingError, isSteamSyncAbortError } from "../steam-sync-errors";
import type { SteamWebApiToken } from "../steam-store-session-config";
import { type SteamCommunitySession } from "../steam-store-session";
import { catalogueFromSteamSchema, fetchSteamCommunityPlayerAchievements, shouldFetchSteamCommunityAchievements } from "../steam-community-achievements";
import { AchievementMemoryStore, withSteamAchievementCatalogue } from "../../achievements/achievement-memory-store";
import { mergeUnlockedAchievementLists } from "../../achievements/merge-unlocked-achievements";
import { UnlockedAchievementsCache } from "../../achievements/unlocked-achievements-cache";
import { fetchSteamGameAchievementSchema } from "../steam-web-api";
import { SteamSyncOrchestratorLayer2 } from "./steam-sync-orchestrator-layer-2";
import { ACHIEVEMENT_FETCH_CONCURRENCY, idleState, formatAchievementHttpDetail, steamUnlocksToLocal, throwIfAborted, fetchWithRetry, mapPool } from "./steam-sync-orchestrator-shared";

export class SteamSyncOrchestratorLayer3 extends SteamSyncOrchestratorLayer2 {
  protected async fetchAchievements(
    token: SteamWebApiToken,
    communitySession: SteamCommunitySession,
    games: SteamSourceLibraryGame[],
    signal: AbortSignal,
    trackProgress = true
  ) {
    const achievementsByAppId = new Map<
      string,
      SteamSourceAchievement[] | undefined
    >();
    let gamesProcessed = 0;
    let rateLimited = false;
    let runGone = false;

    await mapPool(
      games,
      ACHIEVEMENT_FETCH_CONCURRENCY,
      signal,
      async (game, index) => {
        throwIfAborted(signal);

        try {
          if (rateLimited || runGone) {
            steamSyncLogger.log(
              `Skipping achievements for ${game.steamAppId} ${game.name} (HTTP ${runGone ? "409" : "429"})`
            );
            achievementsByAppId.set(game.steamAppId, undefined);
            return;
          }

          const scrapeCommunity = shouldFetchSteamCommunityAchievements(
            game.playTimeInSeconds
          );

          steamSyncLogger.log(
            `GET Steam achievements ${index + 1}/${games.length}`,
            game.steamAppId,
            game.name,
            scrapeCommunity ? "community" : "schema only"
          );

          let schemaPayload: unknown;
          const loadSchema = async (steamAppId: string) => {
            schemaPayload = await fetchSteamGameAchievementSchema(
              token,
              steamAppId,
              signal
            );
            return schemaPayload;
          };

          const response = scrapeCommunity
            ? await fetchWithRetry(
                `achievements ${game.steamAppId}`,
                () =>
                  fetchSteamCommunityPlayerAchievements({
                    steamId64: token.steamId64,
                    steamAppId: game.steamAppId,
                    signal,
                    communityFetch: communitySession.fetch,
                    timeZoneOffsetSeconds:
                      communitySession.timeZoneOffsetSeconds,
                    loadSchema,
                  }),
                signal
              )
            : { achievements: [] };

          if (schemaPayload == null) {
            try {
              schemaPayload = await loadSchema(game.steamAppId);
            } catch (schemaError) {
              steamSyncLogger.log(
                `Schema unavailable for ${game.steamAppId} ${game.name}`,
                schemaError
              );
            }
          }

          if (response != null && typeof response !== "object") {
            steamSyncLogger.log(
              "Unexpected Steam achievements payload",
              game.steamAppId,
              typeof response
            );
          }

          const achievements = parseSteamSourceAchievements(response);
          const catalogue =
            schemaPayload != null
              ? catalogueFromSteamSchema(game.steamAppId, schemaPayload)
              : [];
          const schemaCount =
            catalogue.length > 0 ? catalogue.length : achievements.length;

          const current = AchievementMemoryStore.get("steam", game.steamAppId);
          const unlockedAchievements = mergeUnlockedAchievementLists(
            steamUnlocksToLocal(achievements),
            current?.unlockedAchievements ?? []
          );

          steamSyncLogger.log(
            `Achievements for ${game.steamAppId} ${game.name}: ${unlockedAchievements.length} unlocked / ${schemaCount}`
          );

          AchievementMemoryStore.set(
            "steam",
            game.steamAppId,
            withSteamAchievementCatalogue(
              current,
              catalogue,
              unlockedAchievements
            )
          );
          UnlockedAchievementsCache.invalidate("steam", game.steamAppId);

          await this.persistLocalAchievementCounts(
            game.steamAppId,
            schemaCount,
            unlockedAchievements.length
          );

          achievementsByAppId.set(game.steamAppId, achievements);
        } catch (error) {
          if (isSteamSyncAbortError(error)) throw error;

          // The account session is validated before this loop; one game's page must not fail the run.
          if (
            error instanceof Error &&
            error.name === "SteamSessionRequiredError"
          ) {
            steamSyncLogger.log(
              `Skipping achievements for ${game.steamAppId} ${game.name} (login page)`
            );
            achievementsByAppId.set(game.steamAppId, undefined);
            return;
          }

          const status = getSteamSourceHttpStatus(error);
          const detail = formatAchievementHttpDetail(error, status);

          if (status === 401) {
            throw new SteamSessionRequiredError();
          }

          if (isSteamSourceAchievementSkippable(error)) {
            steamSyncLogger.log(
              `Skipping achievements for ${game.steamAppId} ${game.name} (${detail})`
            );
            achievementsByAppId.set(game.steamAppId, undefined);

            if (isSteamRateLimitStatus(status)) {
              rateLimited = true;
              if (trackProgress) {
                this.setState(idleState());
                this.emitFinished({
                  ok: false,
                  message: "profile/steam-rate-limited",
                  origin: this.origin,
                });
              }
            }

            if (status === 409) {
              runGone = true;
            }
          } else {
            steamSyncLogger.error(
              `Failed achievements for ${game.steamAppId} ${game.name} (${detail})`
            );
            throw error;
          }
        } finally {
          gamesProcessed += 1;

          if (trackProgress && this.state.status === "running") {
            this.setState({
              ...this.state,
              phase: "achievements",
              gamesFound: games.length,
              gamesProcessed,
            });
          }
        }
      }
    );

    if (runGone) {
      throw new SteamSyncRunNotPendingError();
    }

    if (rateLimited) {
      throw new SteamRateLimitedError();
    }

    return achievementsByAppId;
  }
}
