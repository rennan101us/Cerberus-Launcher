import type { GameShop, GameArtifact, CloudSaveAutomaticSyncModeChangedEvent, CloudSaveAutomaticSyncEvent, CloudSaveConflictResolution, RetroArchLegacyBatteryCandidate, CloudSaveOverview, CloudSaveV2FileDetails, CloudSaveSyncProgressPayload, SyncCloudSaveOnGamePageResult, SyncGameCloudSaveResult, SelectCloudSaveCustomPathResult, CloudSaveCustomPathApproval, CloudSaveModalSyncResult, SelectCloudSaveCustomPathApprovalResult, ConfirmCloudSaveCustomPathApprovalResult, ConfirmCloudSaveCustomPathRebindApprovalResult, LegacySaveExportProgress, LegacySaveExportResult, EpicManagedOperationResult, EpicCloudSaveState, EpicCloudSaveSettings, ResolveEpicCloudSaveConflictPayload } from "@types";

export interface CloudSaveElectronApi {
  onCloudSaveAutomaticSyncModeChanged: (
      callback: (event: CloudSaveAutomaticSyncModeChangedEvent) => void
    ) => () => void;
  onCloudSaveAutomaticSync: (
      callback: (event: CloudSaveAutomaticSyncEvent) => void
    ) => () => void;
  getCloudSaveOverview: (
      objectId: string,
      shop: GameShop
    ) => Promise<CloudSaveOverview>;
  getCloudSaveV2FileDetails: (
      objectId: string,
      shop: GameShop
    ) => Promise<CloudSaveV2FileDetails>;
  getRetroArchLegacyBatteryCandidates: (
      objectId: string,
      shop: GameShop
    ) => Promise<RetroArchLegacyBatteryCandidate[]>;
  selectRetroArchLegacyBattery: (
      objectId: string,
      shop: GameShop,
      rawPath: string
    ) => Promise<void>;
  deleteGameCloudSaveData: (
      objectId: string,
      shop: GameShop
    ) => Promise<void>;
  selectCloudSaveCustomPath: (
      objectId: string,
      shop: GameShop,
      kind?: "file" | "dir"
    ) => Promise<SelectCloudSaveCustomPathResult>;
  createCloudSaveCustomPathRebindApproval: (
      objectId: string,
      shop: GameShop,
      rawPath: string
    ) => Promise<CloudSaveCustomPathApproval>;
  confirmCloudSaveCustomPathRebindApproval: (
      approvalId: string,
      objectId: string,
      shop: GameShop
    ) => Promise<ConfirmCloudSaveCustomPathRebindApprovalResult>;
  getPendingCloudSaveCustomPathApproval: (
      objectId: string,
      shop: GameShop
    ) => Promise<CloudSaveCustomPathApproval | null>;
  selectCloudSaveCustomPathApproval: (
      approvalId: string,
      selectedPath?: string,
      selectionMode?: "file" | "dir"
    ) => Promise<SelectCloudSaveCustomPathApprovalResult>;
  confirmCloudSaveCustomPathApproval: (
      approvalId: string
    ) => Promise<ConfirmCloudSaveCustomPathApprovalResult>;
  dismissCloudSaveCustomPathApproval: (approvalId: string) => Promise<void>;
  removeCloudSaveCustomPath: (
      objectId: string,
      shop: GameShop,
      rawPath: string
    ) => Promise<void>;
  setCloudSaveAutomaticSyncEnabled: (
      objectId: string,
      shop: GameShop,
      enabled: boolean
    ) => Promise<boolean>;
  syncCloudSaveOnGamePage: (
      objectId: string,
      shop: GameShop
    ) => Promise<SyncCloudSaveOnGamePageResult>;
  syncGameCloudSave: (
      objectId: string,
      shop: GameShop,
      onProgress?: (progress: CloudSaveSyncProgressPayload) => void
    ) => Promise<SyncGameCloudSaveResult>;
  syncGameCloudSaveFromModal: (
      objectId: string,
      shop: GameShop,
      approvalId: string | null,
      onProgress?: (progress: CloudSaveSyncProgressPayload) => void
    ) => Promise<CloudSaveModalSyncResult>;
  syncCloudSaveAfterCustomPathRebind: (
      objectId: string,
      shop: GameShop,
      rawPath: string,
      onProgress?: (progress: CloudSaveSyncProgressPayload) => void
    ) => Promise<SyncGameCloudSaveResult>;
  resolveCloudSaveConflict: (
      objectId: string,
      shop: GameShop,
      resolution: CloudSaveConflictResolution,
      onProgress?: (progress: CloudSaveSyncProgressPayload) => void
    ) => Promise<SyncGameCloudSaveResult>;
  downloadGameArtifact: (
      objectId: string,
      shop: GameShop,
      gameArtifactId: string
    ) => Promise<void>;
  exportGameArtifact: (
      gameArtifactId: string,
      suggestedName: string,
      onProgress?: (progress: LegacySaveExportProgress) => void
    ) => Promise<LegacySaveExportResult>;
  cancelGameArtifactExport: () => Promise<boolean>;
  getGameArtifacts: (
      objectId: string,
      shop: GameShop
    ) => Promise<GameArtifact[]>;
  getEpicCloudSaveState: (
      epicObjectId: string
    ) => Promise<EpicCloudSaveState>;
  setEpicCloudSaveSettings: (
      epicObjectId: string,
      settings: EpicCloudSaveSettings
    ) => Promise<EpicManagedOperationResult>;
  syncEpicCloudSaves: (epicObjectId: string) => Promise<EpicCloudSaveState>;
  resolveEpicCloudSaveConflict: (
      payload: ResolveEpicCloudSaveConflictPayload
    ) => Promise<EpicCloudSaveState>;
  onEpicCloudSaveStateChanged: (
      callback: (state: EpicCloudSaveState) => void
    ) => () => void;
}
