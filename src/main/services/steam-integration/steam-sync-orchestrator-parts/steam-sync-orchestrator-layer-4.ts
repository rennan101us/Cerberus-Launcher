import { HydraApi } from "../../hydra-api";
import { steamSyncLogger } from "../../logger";
import type { SteamSnapshotPayload } from "@types";
import { getSteamSourceHttpStatus } from "../steam-source-retry";
import { buildLegacySteamSnapshotFallback, chunkSteamSnapshot, uploadSteamSnapshotChunks } from "../steam-sync-snapshot";
import { SteamSyncOrchestratorLayer3 } from "./steam-sync-orchestrator-layer-3";
import { INTEGRATION_ENDPOINT, throwIfAborted } from "./steam-sync-orchestrator-shared";

export class SteamSyncOrchestratorLayer4 extends SteamSyncOrchestratorLayer3 {
  protected async publishSnapshot(
    syncRunId: string,
    snapshot: SteamSnapshotPayload,
    signal: AbortSignal
  ) {
    throwIfAborted(signal);

    const chunks = chunkSteamSnapshot(snapshot);
    const setPublishProgress = (uploadedChunks: number) =>
      this.setState({
        status: "running",
        syncRunId,
        phase: "publishing",
        gamesFound: chunks.length + 1,
        gamesProcessed: uploadedChunks,
      });

    setPublishProgress(0);
    const unlockedCount = snapshot.games.reduce(
      (total, game) => total + (game.achievements?.length ?? 0),
      0
    );

    steamSyncLogger.log(
      "PUT snapshot chunks",
      chunks.length,
      "chunks,",
      snapshot.games.length,
      "games,",
      unlockedCount,
      "unlocked achievements"
    );

    try {
      await uploadSteamSnapshotChunks(
        chunks,
        async (chunk, chunkIndex) => {
          throwIfAborted(signal);
          await HydraApi.put(
            `${INTEGRATION_ENDPOINT}/sync/${syncRunId}/snapshot/chunks/${chunkIndex}`,
            chunk,
            { signal }
          );
          setPublishProgress(chunkIndex + 1);
        },
        async () => {
          throwIfAborted(signal);
          await HydraApi.post(
            `${INTEGRATION_ENDPOINT}/sync/${syncRunId}/snapshot/commit`,
            undefined,
            { signal }
          );
          setPublishProgress(chunks.length + 1);
        }
      );
    } catch (error) {
      if (getSteamSourceHttpStatus(error) !== 404) throw error;

      const legacyFallback = buildLegacySteamSnapshotFallback(snapshot);

      steamSyncLogger.log(
        "Chunked snapshot endpoint unavailable; using legacy snapshot endpoint",
        { deferredAchievementGames: legacyFallback.gameUploads.length }
      );
      throwIfAborted(signal);
      await HydraApi.put(
        `${INTEGRATION_ENDPOINT}/sync/${syncRunId}/snapshot`,
        legacyFallback.snapshot,
        { signal }
      );

      for (const gameUpload of legacyFallback.gameUploads) {
        for (const chunk of gameUpload.chunks) {
          throwIfAborted(signal);
          await HydraApi.put(
            `${INTEGRATION_ENDPOINT}/games/${encodeURIComponent(gameUpload.steamAppId)}`,
            chunk,
            { signal }
          );
        }
      }
    }

    steamSyncLogger.log("Snapshot published");
  }

  protected async cancelPendingRun(syncRunId: string) {
    if (!syncRunId) return;

    steamSyncLogger.log("DELETE pending run", syncRunId);

    try {
      await HydraApi.delete(`${INTEGRATION_ENDPOINT}/sync/${syncRunId}`);
      steamSyncLogger.log("Pending run cancelled", syncRunId);
    } catch (error) {
      steamSyncLogger.error("Failed to cancel pending run", syncRunId, error);
    }
  }
}
