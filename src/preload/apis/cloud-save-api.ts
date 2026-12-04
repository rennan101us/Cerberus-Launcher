import { ipcRenderer } from "electron";
import { invokeCloudSaveOperation, invokeGameArtifactExport } from "./preload-helpers";
import type { GameShop, CloudSaveAutomaticSyncModeChangedEvent, CloudSaveAutomaticSyncEvent, CloudSaveConflictResolution, CloudSaveOverview, RetroArchLegacyBatteryCandidate, CloudSaveV2FileDetails, CloudSaveSyncProgressPayload, SyncCloudSaveOnGamePageResult, SelectCloudSaveCustomPathResult, CloudSaveCustomPathApproval, CloudSaveModalSyncResult, SelectCloudSaveCustomPathApprovalResult, ConfirmCloudSaveCustomPathApprovalResult, ConfirmCloudSaveCustomPathRebindApprovalResult, LegacySaveExportProgress, LegacySaveExportResult, EpicManagedOperationResult, EpicCloudSaveState, EpicCloudSaveSettings, ResolveEpicCloudSaveConflictPayload } from "@types";

export const cloudSaveApi = {
  onCloudSaveAutomaticSyncModeChanged: (
    callback: (event: CloudSaveAutomaticSyncModeChangedEvent) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: CloudSaveAutomaticSyncModeChangedEvent
    ) => callback(payload);
    ipcRenderer.on("on-cloud-save-automatic-sync-mode-changed", listener);
    return () =>
      ipcRenderer.removeListener(
        "on-cloud-save-automatic-sync-mode-changed",
        listener
      );
  },
  onCloudSaveAutomaticSync: (
    callback: (event: CloudSaveAutomaticSyncEvent) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: CloudSaveAutomaticSyncEvent
    ) => callback(payload);
    ipcRenderer.on("on-cloud-save-automatic-sync", listener);
    return () =>
      ipcRenderer.removeListener("on-cloud-save-automatic-sync", listener);
  },
  getCloudSaveOverview: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke(
      "getCloudSaveOverview",
      objectId,
      shop
    ) as Promise<CloudSaveOverview>,
  getCloudSaveV2FileDetails: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke(
      "getCloudSaveV2FileDetails",
      objectId,
      shop
    ) as Promise<CloudSaveV2FileDetails>,
  getRetroArchLegacyBatteryCandidates: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke(
      "getRetroArchLegacyBatteryCandidates",
      objectId,
      shop
    ) as Promise<RetroArchLegacyBatteryCandidate[]>,
  selectRetroArchLegacyBattery: (
    objectId: string,
    shop: GameShop,
    rawPath: string
  ) =>
    ipcRenderer.invoke(
      "selectRetroArchLegacyBattery",
      objectId,
      shop,
      rawPath
    ) as Promise<void>,
  deleteGameCloudSaveData: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke(
      "deleteGameCloudSaveData",
      objectId,
      shop
    ) as Promise<void>,
  selectCloudSaveCustomPath: (
    objectId: string,
    shop: GameShop,
    kind: "file" | "dir" = "dir"
  ) =>
    ipcRenderer.invoke(
      "selectCloudSaveCustomPath",
      objectId,
      shop,
      kind
    ) as Promise<SelectCloudSaveCustomPathResult>,
  createCloudSaveCustomPathRebindApproval: (
    objectId: string,
    shop: GameShop,
    rawPath: string
  ) =>
    ipcRenderer.invoke(
      "createCloudSaveCustomPathRebindApproval",
      objectId,
      shop,
      rawPath
    ) as Promise<CloudSaveCustomPathApproval>,
  confirmCloudSaveCustomPathRebindApproval: (
    approvalId: string,
    objectId: string,
    shop: GameShop
  ) =>
    ipcRenderer.invoke(
      "confirmCloudSaveCustomPathRebindApproval",
      approvalId,
      objectId,
      shop
    ) as Promise<ConfirmCloudSaveCustomPathRebindApprovalResult>,
  getPendingCloudSaveCustomPathApproval: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke(
      "getPendingCloudSaveCustomPathApproval",
      objectId,
      shop
    ) as Promise<CloudSaveCustomPathApproval | null>,
  selectCloudSaveCustomPathApproval: (
    approvalId: string,
    selectedPath?: string,
    selectionMode?: "file" | "dir"
  ) =>
    ipcRenderer.invoke(
      "selectCloudSaveCustomPathApproval",
      approvalId,
      selectedPath,
      selectionMode
    ) as Promise<SelectCloudSaveCustomPathApprovalResult>,
  confirmCloudSaveCustomPathApproval: (approvalId: string) =>
    ipcRenderer.invoke(
      "confirmCloudSaveCustomPathApproval",
      approvalId
    ) as Promise<ConfirmCloudSaveCustomPathApprovalResult>,
  dismissCloudSaveCustomPathApproval: (approvalId: string) =>
    ipcRenderer.invoke(
      "dismissCloudSaveCustomPathApproval",
      approvalId
    ) as Promise<void>,
  removeCloudSaveCustomPath: (
    objectId: string,
    shop: GameShop,
    rawPath: string
  ) =>
    ipcRenderer.invoke(
      "removeCloudSaveCustomPath",
      objectId,
      shop,
      rawPath
    ) as Promise<void>,
  setCloudSaveAutomaticSyncEnabled: (
    objectId: string,
    shop: GameShop,
    enabled: boolean
  ) =>
    ipcRenderer.invoke(
      "setCloudSaveAutomaticSyncEnabled",
      objectId,
      shop,
      enabled
    ) as Promise<boolean>,
  syncCloudSaveOnGamePage: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke(
      "syncCloudSaveOnGamePage",
      objectId,
      shop
    ) as Promise<SyncCloudSaveOnGamePageResult>,
  syncGameCloudSave: (
    objectId: string,
    shop: GameShop,
    onProgress?: (progress: CloudSaveSyncProgressPayload) => void
  ) =>
    invokeCloudSaveOperation("syncGameCloudSave", [objectId, shop], onProgress),
  syncGameCloudSaveFromModal: (
    objectId: string,
    shop: GameShop,
    approvalId: string | null,
    onProgress?: (progress: CloudSaveSyncProgressPayload) => void
  ) =>
    invokeCloudSaveOperation<CloudSaveModalSyncResult>(
      "syncGameCloudSaveFromModal",
      [objectId, shop, approvalId],
      onProgress
    ),
  syncCloudSaveAfterCustomPathRebind: (
    objectId: string,
    shop: GameShop,
    rawPath: string,
    onProgress?: (progress: CloudSaveSyncProgressPayload) => void
  ) =>
    invokeCloudSaveOperation(
      "syncCloudSaveAfterCustomPathRebind",
      [objectId, shop, rawPath],
      onProgress
    ),
  resolveCloudSaveConflict: (
    objectId: string,
    shop: GameShop,
    resolution: CloudSaveConflictResolution,
    onProgress?: (progress: CloudSaveSyncProgressPayload) => void
  ) =>
    invokeCloudSaveOperation(
      "resolveCloudSaveConflict",
      [objectId, shop, resolution],
      onProgress
    ),
  downloadGameArtifact: (
    objectId: string,
    shop: GameShop,
    gameArtifactId: string
  ) =>
    ipcRenderer.invoke("downloadGameArtifact", objectId, shop, gameArtifactId),
  exportGameArtifact: (
    gameArtifactId: string,
    suggestedName: string,
    onProgress?: (progress: LegacySaveExportProgress) => void
  ): Promise<LegacySaveExportResult> =>
    invokeGameArtifactExport(gameArtifactId, suggestedName, onProgress),
  cancelGameArtifactExport: (): Promise<boolean> =>
    ipcRenderer.invoke("cancelGameArtifactExport"),
  getGameArtifacts: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke("getGameArtifacts", objectId, shop),
  getEpicCloudSaveState: (epicObjectId: string) =>
    ipcRenderer.invoke(
      "getEpicCloudSaveState",
      epicObjectId
    ) as Promise<EpicCloudSaveState>,
  setEpicCloudSaveSettings: (
    epicObjectId: string,
    settings: EpicCloudSaveSettings
  ) =>
    ipcRenderer.invoke(
      "setEpicCloudSaveSettings",
      epicObjectId,
      settings
    ) as Promise<EpicManagedOperationResult>,
  syncEpicCloudSaves: (epicObjectId: string) =>
    ipcRenderer.invoke(
      "syncEpicCloudSaves",
      epicObjectId
    ) as Promise<EpicCloudSaveState>,
  resolveEpicCloudSaveConflict: (
    payload: ResolveEpicCloudSaveConflictPayload
  ) =>
    ipcRenderer.invoke(
      "resolveEpicCloudSaveConflict",
      payload
    ) as Promise<EpicCloudSaveState>,
  onEpicCloudSaveStateChanged: (cb: (state: EpicCloudSaveState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: EpicCloudSaveState
    ) => cb(state);
    ipcRenderer.on("on-epic-cloud-save-state-changed", listener);
    return () => {
      ipcRenderer.removeListener("on-epic-cloud-save-state-changed", listener);
    };
  },
};
