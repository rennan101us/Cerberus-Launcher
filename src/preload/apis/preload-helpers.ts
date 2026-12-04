import { ipcRenderer } from "electron";
import { randomUUID } from "node:crypto";
import type {
  GameRunning,
  CloudSaveSyncIpcProgressPayload,
  CloudSaveSyncProgressPayload,
  SyncGameCloudSaveResult,
  LegacySaveExportIpcProgress,
  LegacySaveExportProgress,
  LegacySaveExportResult,
} from "@types";

export type RunningGames = Pick<
  GameRunning,
  "id" | "sessionDurationInMillis" | "recompilationSlug"
>[];

export const runningGamesListeners = new Set<(games: RunningGames) => void>();
let runningGamesRevision = 0;

export const bumpRunningGamesRevision = () => {
  runningGamesRevision++;
};

export const notifyRunningGames = async (
  _event: Electron.IpcRendererEvent,
  games?: RunningGames
) => {
  const revision = ++runningGamesRevision;
  try {
    // Cloud streaming can emit an invalidation without a game list.
    const snapshot: RunningGames =
      games ?? (await ipcRenderer.invoke("getGamesRunning"));
    if (revision !== runningGamesRevision) return;
    for (const listener of runningGamesListeners) {
      try {
        listener(snapshot);
      } catch (error) {
        console.error("Failed to notify a running-games listener", error);
      }
    }
  } catch (error) {
    console.error("Failed to read running games", error);
  }
};

export const invokeCloudSaveOperation = async <TResult = SyncGameCloudSaveResult>(
  channel:
    | "syncGameCloudSave"
    | "syncGameCloudSaveFromModal"
    | "syncCloudSaveAfterCustomPathRebind"
    | "resolveCloudSaveConflict",
  args: unknown[],
  onProgress?: (progress: CloudSaveSyncProgressPayload) => void
) => {
  const operationId = randomUUID();
  const listener = (
    _event: Electron.IpcRendererEvent,
    progress: CloudSaveSyncIpcProgressPayload
  ) => {
    if (progress.operationId === operationId) onProgress?.(progress);
  };
  ipcRenderer.on("on-cloud-save-sync-progress", listener);
  try {
    return (await ipcRenderer.invoke(channel, operationId, ...args)) as TResult;
  } finally {
    ipcRenderer.removeListener("on-cloud-save-sync-progress", listener);
  }
};

export const invokeGameArtifactExport = async (
  gameArtifactId: string,
  suggestedName: string,
  onProgress?: (progress: LegacySaveExportProgress) => void
): Promise<LegacySaveExportResult> => {
  const operationId = randomUUID();
  const listener = (
    _event: Electron.IpcRendererEvent,
    progress: LegacySaveExportIpcProgress
  ) => {
    if (progress.operationId === operationId) onProgress?.(progress);
  };

  ipcRenderer.on("on-game-artifact-export-progress", listener);
  try {
    return await ipcRenderer.invoke(
      "exportGameArtifact",
      operationId,
      gameArtifactId,
      suggestedName
    );
  } finally {
    ipcRenderer.removeListener("on-game-artifact-export-progress", listener);
  }
};
