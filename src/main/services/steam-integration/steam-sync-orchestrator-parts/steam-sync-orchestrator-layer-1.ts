import { HydraApi } from "../../hydra-api";
import { steamSyncLogger } from "../../logger";
import { WindowManager } from "../../window-manager";
import type { SteamIntegrationStatus, SteamSourceLibraryGame, SteamSyncRunStatus, SteamSyncOrigin, SteamSyncState } from "@types";
import { isSteamSyncConflict } from "../steam-source-retry";
import { SteamAccountMismatchError, SteamSessionRequiredError, SteamSyncInProgressError, isSteamSyncAbortError } from "../steam-sync-errors";
import type { SteamWebApiToken } from "../steam-store-session-config";
import { getSteamWebApiToken } from "../steam-store-session";
import { fetchSteamFamilyGroupForUser, fetchSteamFamilyPlaytimeSummary, fetchSteamLastPlayedTimes, fetchSteamSharedLibraryApps } from "../steam-web-api";
import { countSteamFamilyPlaytimeEntries, mergeSteamFamilyPlaytimeMaps, mergeSteamOwnedAndFamilyGames, parseSteamFamilyGroupId, parseSteamFamilyPlaytimeByAppId, parseSteamLastPlayedTimes, parseSteamSharedLibraryApps, playtimeMapFromSharedApps, type SteamFamilyPlaytime, type SteamFamilySharedApp } from "../steam-family-library";
import { INTEGRATION_ENDPOINT, idleState, clearPersistedSyncRunId, fetchWithRetry } from "./steam-sync-orchestrator-shared";

export class SteamSyncOrchestratorLayer1 {
  protected state: SteamSyncState = idleState();

  protected abortController: AbortController | null = null;

  protected runPromise: Promise<void> | null = null;

  protected hasEmittedFinished = false;

  protected origin: SteamSyncOrigin = "manual";

  getState() {
    return this.state;
  }

  protected setState(state: SteamSyncState) {
    this.state = state;
    WindowManager.sendToAppWindows("on-steam-sync-progress", state);
  }

  clearReconnectRequired() {
    if (this.state.status === "idle" && this.state.requiresReconnect) {
      this.setState(idleState());
    }
  }

  async reconcilePersistedRun(latestSyncRunStatus?: SteamSyncRunStatus | null) {
    if (latestSyncRunStatus === "PENDING") {
      return;
    }

    await clearPersistedSyncRunId();
  }

  protected async createOrResumeRun(signal: AbortSignal) {
    steamSyncLogger.log("POST", `${INTEGRATION_ENDPOINT}/sync`);

    try {
      const { syncRunId } = await HydraApi.post<{ syncRunId: string }>(
        `${INTEGRATION_ENDPOINT}/sync`,
        undefined,
        { signal }
      );

      steamSyncLogger.log("Created sync run", syncRunId);
      return syncRunId;
    } catch (error) {
      if (!isSteamSyncConflict(error)) {
        throw error;
      }

      steamSyncLogger.log("POST /sync returned 409, reading latestSyncRun");

      const status = await HydraApi.get<SteamIntegrationStatus>(
        INTEGRATION_ENDPOINT,
        undefined,
        { signal }
      );

      if (
        status.connected &&
        status.latestSyncRun?.status === "PENDING" &&
        status.latestSyncRun.id
      ) {
        steamSyncLogger.log("Resuming PENDING run", status.latestSyncRun.id);
        return status.latestSyncRun.id;
      }

      if (status.connected && status.latestSyncRun?.status === "RUNNING") {
        steamSyncLogger.log(
          "Another Steam sync is RUNNING",
          status.latestSyncRun.id
        );
        throw new SteamSyncInProgressError();
      }

      steamSyncLogger.error("409 without a resumable PENDING run", status);
      throw error;
    }
  }

  protected async resolveSteamSession(signal: AbortSignal) {
    const status = await HydraApi.get<SteamIntegrationStatus>(
      INTEGRATION_ENDPOINT,
      undefined,
      { signal }
    );

    if (!status.connected) {
      throw new SteamSessionRequiredError();
    }

    const token = await getSteamWebApiToken(signal);
    if (token.steamId64 !== status.steamId64) {
      steamSyncLogger.error(
        "Steam store session does not match linked SteamID64",
        token.steamId64,
        status.steamId64
      );
      throw new SteamAccountMismatchError();
    }

    return token;
  }

  protected async fetchLastPlayedPlaytimeMap(
    token: SteamWebApiToken,
    signal: AbortSignal
  ) {
    try {
      steamSyncLogger.log("GET Steam ClientGetLastPlayedTimes");
      const lastPlayedPayload = await fetchWithRetry(
        "last played times",
        () => fetchSteamLastPlayedTimes(token, signal),
        signal
      );
      return parseSteamLastPlayedTimes(lastPlayedPayload);
    } catch (error) {
      if (isSteamSyncAbortError(error)) {
        throw error;
      }

      steamSyncLogger.log("Steam last played times unavailable", error);
      return new Map<string, SteamFamilyPlaytime>();
    }
  }

  protected async mergeFamilyLibrary(
    ownedGames: SteamSourceLibraryGame[],
    token: SteamWebApiToken,
    signal: AbortSignal
  ) {
    const playtimeSources = [
      await this.fetchLastPlayedPlaytimeMap(token, signal),
    ];
    let familyApps: SteamFamilySharedApp[] = [];

    try {
      steamSyncLogger.log("GET Steam GetFamilyGroupForUser");
      const groupPayload = await fetchWithRetry(
        "family group",
        () => fetchSteamFamilyGroupForUser(token, signal),
        signal
      );
      const familyGroupId = parseSteamFamilyGroupId(groupPayload);
      if (!familyGroupId) {
        steamSyncLogger.log("Steam family group not found");
      } else {
        steamSyncLogger.log("GET Steam GetSharedLibraryApps");
        const sharedPayload = await fetchWithRetry(
          "family library",
          () => fetchSteamSharedLibraryApps(token, familyGroupId, signal),
          signal
        );
        familyApps = parseSteamSharedLibraryApps(sharedPayload);
        playtimeSources.push(playtimeMapFromSharedApps(familyApps));

        try {
          steamSyncLogger.log("GET Steam GetPlaytimeSummary");
          const playtimePayload = await fetchWithRetry(
            "family playtime",
            () => fetchSteamFamilyPlaytimeSummary(token, familyGroupId, signal),
            signal
          );
          playtimeSources.push(
            parseSteamFamilyPlaytimeByAppId(playtimePayload, token.steamId64)
          );
        } catch (error) {
          if (isSteamSyncAbortError(error)) {
            throw error;
          }

          steamSyncLogger.log("Steam family playtime unavailable", error);
        }
      }
    } catch (error) {
      if (isSteamSyncAbortError(error)) {
        throw error;
      }

      steamSyncLogger.log("Steam family library unavailable", error);
    }

    const playtimeByAppId = mergeSteamFamilyPlaytimeMaps(...playtimeSources);
    const games = mergeSteamOwnedAndFamilyGames(
      ownedGames,
      familyApps,
      playtimeByAppId
    );
    steamSyncLogger.log(
      "Family library games found",
      familyApps.length,
      "merged total",
      games.length,
      "with playtime",
      countSteamFamilyPlaytimeEntries(playtimeByAppId)
    );
    return games;
  }
}
