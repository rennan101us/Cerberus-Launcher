import { isSteamReconnectRequired } from "@shared";
import { HydraApi } from "../../hydra-api";
import { mergeWithRemoteGames } from "../../library-sync";
import { steamSyncLogger } from "../../logger";
import { WindowManager } from "../../window-manager";
import type { SteamIntegrationStatus, SteamSyncOrigin } from "@types";
import { SteamAccountMismatchError, SteamSessionRequiredError, SteamSyncInProgressError, SteamSyncRunNotPendingError, isSteamSyncAbortError } from "../steam-sync-errors";
import { readSteamCommunitySession } from "../steam-store-session";
import { buildSteamSnapshot } from "../steam-sync-snapshot";
import { linkImportedSteamGameExecutables } from "../link-imported-steam-executables";
import { watchSteamLibraries } from "../steam-install-watcher";
import { AchievementWatcherManager } from "../../achievements/achievement-watcher-manager";
import { SteamSyncOrchestratorLayer4 } from "./steam-sync-orchestrator-layer-4";
import { INTEGRATION_ENDPOINT, idleState, getSteamSyncFailureMessage, throwIfAborted, persistSyncRunId, clearPersistedSyncRunId } from "./steam-sync-orchestrator-shared";

export class SteamSyncOrchestratorLayer5 extends SteamSyncOrchestratorLayer4 {
  protected async run(signal: AbortSignal) {
    let syncRunId = "";
    let snapshotPublished = false;

    steamSyncLogger.log("Steam sync started");

    try {
      syncRunId = await this.createOrResumeRun(signal);
      throwIfAborted(signal);

      await persistSyncRunId(syncRunId);
      this.setState({
        status: "running",
        syncRunId,
        phase: "library",
        gamesFound: 0,
        gamesProcessed: 0,
      });

      const token = await this.resolveSteamSession(signal);
      throwIfAborted(signal);

      const communitySession = await readSteamCommunitySession(signal);
      const communityLogin = communitySession.login;
      if (communityLogin.status === "logged-out") {
        throw new SteamSessionRequiredError();
      }
      if (
        communityLogin.status === "logged-in" &&
        communityLogin.steamId64 !== token.steamId64
      ) {
        steamSyncLogger.error(
          "Steam Community session does not match linked SteamID64",
          communityLogin.steamId64,
          token.steamId64
        );
        throw new SteamAccountMismatchError();
      }

      const games = await this.fetchLibrary(token, signal);
      throwIfAborted(signal);

      this.setState({
        status: "running",
        syncRunId,
        phase: "achievements",
        gamesFound: games.length,
        gamesProcessed: 0,
      });

      const achievementsByAppId = await this.fetchAchievements(
        token,
        communitySession,
        games,
        signal
      );
      throwIfAborted(signal);

      const snapshot = buildSteamSnapshot(games, achievementsByAppId);

      await this.publishSnapshot(syncRunId, snapshot, signal);
      snapshotPublished = true;

      steamSyncLogger.log("Merging remote games into local library");
      this.setState({
        status: "running",
        syncRunId,
        phase: "merging",
        gamesFound: 0,
        gamesProcessed: 0,
      });
      const linkedExecutableCount = await AchievementWatcherManager.runBatch(
        async () => {
          await mergeWithRemoteGames((processed, total) => {
            if (signal.aborted) return;

            this.setState({
              status: "running",
              syncRunId,
              phase: "merging",
              gamesFound: total,
              gamesProcessed: processed,
            });
          });
          steamSyncLogger.log("Remote games merged");
          WindowManager.sendToAppWindows("on-library-batch-complete");

          this.setState({
            status: "running",
            syncRunId,
            phase: "executables",
            gamesFound: 0,
            gamesProcessed: 0,
          });

          return linkImportedSteamGameExecutables((processed, total) => {
            if (signal.aborted) return;

            this.setState({
              status: "running",
              syncRunId,
              phase: "executables",
              gamesFound: total,
              gamesProcessed: processed,
            });
          });
        }
      );
      steamSyncLogger.log("Library merge finished", {
        linkedExecutableCount,
      });
      void watchSteamLibraries();
      WindowManager.sendToAppWindows("on-library-batch-complete");

      this.setState({
        status: "running",
        syncRunId,
        phase: "finishing",
        gamesFound: 0,
        gamesProcessed: 0,
      });

      const status =
        await HydraApi.get<SteamIntegrationStatus>(INTEGRATION_ENDPOINT);

      steamSyncLogger.log("Steam sync succeeded", {
        lastSyncedAt:
          status.connected || status.snapshotPreserved
            ? status.lastSyncedAt
            : null,
        latestSyncRun:
          status.connected || status.snapshotPreserved
            ? status.latestSyncRun
            : null,
      });

      await clearPersistedSyncRunId();
      this.setState(idleState());
      this.emitFinished({ ok: true, status, origin: this.origin });
    } catch (error) {
      const aborted = isSteamSyncAbortError(error);

      if (aborted) {
        steamSyncLogger.log("Steam sync aborted", syncRunId || "(no run id)");
        if (!snapshotPublished) {
          await this.cancelPendingRun(syncRunId);
        }
        await clearPersistedSyncRunId();
        this.setState(idleState());
        this.emitFinished({
          ok: false,
          message: "steam-sync-aborted",
          origin: this.origin,
        });
        return;
      }

      if (error instanceof SteamSyncInProgressError) {
        steamSyncLogger.error("Steam sync already running on the server");
        this.setState(idleState());
        this.emitFinished({
          ok: false,
          message: error.message,
          origin: this.origin,
        });
        return;
      }

      const message = getSteamSyncFailureMessage(error);

      steamSyncLogger.error("Steam sync failed", message);
      this.setState(
        isSteamReconnectRequired(message)
          ? { status: "idle", requiresReconnect: true }
          : idleState()
      );
      this.emitFinished({ ok: false, message, origin: this.origin });
      if (
        !snapshotPublished &&
        !(error instanceof SteamSyncRunNotPendingError)
      ) {
        await this.cancelPendingRun(syncRunId);
      }
      await clearPersistedSyncRunId();
    }
  }

  async start(origin: SteamSyncOrigin = "manual") {
    if (this.state.status === "running" || this.state.status === "cancelling") {
      steamSyncLogger.log(
        "Start ignored, sync already",
        this.state.status,
        this.state.syncRunId
      );
      return this.state;
    }

    this.hasEmittedFinished = false;
    this.origin = origin;
    this.abortController = new AbortController();
    this.setState({
      status: "running",
      syncRunId: "",
      phase: "starting",
      gamesFound: 0,
      gamesProcessed: 0,
    });

    const { signal } = this.abortController;
    this.runPromise = this.run(signal).finally(() => {
      this.runPromise = null;
      this.abortController = null;
    });

    return this.state;
  }

  async waitForCurrentRun() {
    for (;;) {
      const currentRun = this.runPromise;
      if (currentRun === null) return;
      await currentRun;
    }
  }
}
