import { steamSyncLogger } from "../logger";
import type { SteamGameSyncPayload, SteamSnapshotPayload } from "@types";
import { parseSteamSourceLibrary } from "./steam-source-payload";
import { isSteamSyncAbortError } from "./steam-sync-errors";
import type { SteamWebApiToken } from "./steam-store-session-config";
import { readSteamCommunitySession } from "./steam-store-session";
import { fetchSteamFamilyGroupForUser, fetchSteamFamilyPlaytimeSummary, fetchSteamOwnedGame, fetchSteamSharedLibraryApps } from "./steam-web-api";
import { mergeSteamFamilyPlaytimeMaps, mergeSteamOwnedAndFamilyGames, parseSteamFamilyGroupId, parseSteamFamilyPlaytimeByAppId, parseSteamSharedLibraryApps, playtimeMapFromSharedApps, type SteamFamilyPlaytime, type SteamFamilySharedApp } from "./steam-family-library";
import { buildSteamSnapshot } from "./steam-sync-snapshot";
import { SteamSyncOrchestratorLayer5 } from "./steam-sync-orchestrator-parts/steam-sync-orchestrator-layer-5";
import { throwIfAborted, fetchWithRetry } from "./steam-sync-orchestrator-parts/steam-sync-orchestrator-shared";
export * from "./steam-sync-orchestrator-parts/steam-sync-orchestrator-shared";

export class SteamSyncOrchestrator extends SteamSyncOrchestratorLayer5 {
  protected async fetchFamilyGame(
    token: SteamWebApiToken,
    steamAppId: string,
    signal: AbortSignal
  ) {
    const groupPayload = await fetchWithRetry(
      "family group",
      () => fetchSteamFamilyGroupForUser(token, signal),
      signal
    );
    const familyGroupId = parseSteamFamilyGroupId(groupPayload);
    if (!familyGroupId) {
      return {
        apps: [] as SteamFamilySharedApp[],
        playtimeSources: [] as Map<string, SteamFamilyPlaytime>[],
      };
    }

    const sharedPayload = await fetchWithRetry(
      `family game ${steamAppId}`,
      () => fetchSteamSharedLibraryApps(token, familyGroupId, signal),
      signal
    );
    const apps = parseSteamSharedLibraryApps(sharedPayload).filter(
      (game) => game.steamAppId === steamAppId
    );
    const playtimeSources = [playtimeMapFromSharedApps(apps)];

    try {
      const playtimePayload = await fetchWithRetry(
        `family playtime ${steamAppId}`,
        () => fetchSteamFamilyPlaytimeSummary(token, familyGroupId, signal),
        signal
      );
      playtimeSources.push(
        parseSteamFamilyPlaytimeByAppId(playtimePayload, token.steamId64)
      );
    } catch (error) {
      if (isSteamSyncAbortError(error)) throw error;
      steamSyncLogger.log("Steam family playtime unavailable", error);
    }

    return { apps, playtimeSources };
  }

  async collectGameSyncPayload(
    steamAppId: string,
    signal: AbortSignal
  ): Promise<SteamGameSyncPayload> {
    const token = await this.resolveSteamSession(signal);
    throwIfAborted(signal);

    const ownedPayload = await fetchWithRetry(
      `game ${steamAppId}`,
      () => fetchSteamOwnedGame(token, steamAppId, signal),
      signal
    );
    const ownedGames = parseSteamSourceLibrary(ownedPayload).filter(
      (game) => game.steamAppId === steamAppId
    );
    const playtimeSources = [
      await this.fetchLastPlayedPlaytimeMap(token, signal),
    ];
    const family =
      ownedGames.length === 0
        ? await this.fetchFamilyGame(token, steamAppId, signal)
        : { apps: [], playtimeSources: [] };
    playtimeSources.push(...family.playtimeSources);

    const game = mergeSteamOwnedAndFamilyGames(
      ownedGames,
      family.apps,
      mergeSteamFamilyPlaytimeMaps(...playtimeSources)
    ).find((candidate) => candidate.steamAppId === steamAppId);

    if (!game) {
      throw new Error(`steam-game-not-found:${steamAppId}`);
    }

    let achievements:
      | SteamSnapshotPayload["games"][number]["achievements"]
      | undefined;
    try {
      const communitySession = await readSteamCommunitySession(signal);
      const communityLogin = communitySession.login;
      if (
        communityLogin.status === "logged-in" &&
        communityLogin.steamId64 !== token.steamId64
      ) {
        steamSyncLogger.log(
          `Skipping Steam achievements for ${steamAppId}: Community session belongs to another account`
        );
      } else if (communityLogin.status !== "logged-out") {
        const achievementsByAppId = await this.fetchAchievements(
          token,
          communitySession,
          [game],
          signal,
          false
        );
        achievements = buildSteamSnapshot([game], achievementsByAppId).games[0]
          ?.achievements;
      }
    } catch (error) {
      if (isSteamSyncAbortError(error)) throw error;
      steamSyncLogger.log(
        `Steam achievements unavailable for ${steamAppId}`,
        error
      );
    }

    return {
      playTimeInSeconds: game.playTimeInSeconds,
      lastPlayedAt: game.lastPlayedAt,
      ...(achievements ? { achievements } : {}),
    };
  }

  async cancel() {
    if (this.state.status !== "running") {
      steamSyncLogger.log("Cancel ignored, sync is", this.state.status);
      return;
    }

    const syncRunId = this.state.syncRunId;
    steamSyncLogger.log("Cancel requested", syncRunId || "(no run id yet)");
    this.setState({ status: "cancelling", syncRunId });
    this.abortController?.abort();
    await this.runPromise?.catch(() => {});
  }
}

export const steamSyncOrchestrator = new SteamSyncOrchestrator();
