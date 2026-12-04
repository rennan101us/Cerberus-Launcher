import type { CloudSaveGameId, UserLocationCoverage, CloudSaveCustomPath, CloudSaveUnresolvedCustomPath } from "./cloud-save-1.types";

export type SnapshotVariant =
  | {
      variantId: string;
      kind: "default";
    }
  | {
      variantId: string;
      kind: "steam-account";
      steamId64: string;
    }
  | {
      variantId: string;
      kind: "opaque-folder";
      concreteFolderId: string;
    };

export interface CloudSaveFileIdentity {
  variantId: string;
  rawPath: string;
  relativePath: string;
}

export interface SnapshotFile extends CloudSaveFileIdentity {
  hash: string;
  sizeBytes: number;
  lastModifiedAt: string;
  stateMetadata?: CloudSaveStateMetadata;
}

export interface CloudSaveStateMetadata {
  emulatorId: string;
  coreId?: string;
  version?: string;
  hostPlatform?: string;
}

export type UserVariantSnapshotFile = SnapshotFile;

export type RestoreManifestFile = SnapshotFile;

export interface BuildSnapshotAggregateHashInput {
  variants: SnapshotVariant[];
  files: SnapshotFile[];
}

export interface RestoreManifestResponse {
  snapshot: CloudSaveGameId & {
    id: string;
    version: number;
  };
  customPathRawPaths: string[];
  variants: SnapshotVariant[];
  files: RestoreManifestFile[];
}

export interface RemoteSnapshotSummary {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  fileCount: number;
  totalSizeBytes: number;
  aggregateHash: string;
}

export type CloudSaveState =
  | "synced"
  | "partial"
  | "local-ahead"
  | "remote-ahead"
  | "conflict"
  | "untracked";

export interface CloudSaveStateResult {
  state: CloudSaveState;
  hasChanged: boolean;
  activeRemoteSnapshot: RemoteSnapshotSummary | null;
}

export interface RetroArchLocalBatteryCandidate {
  romPath: string;
  signature: string;
  files: Array<{
    relativePath: string;
    path: string;
    hash: string;
    lastModifiedAt: string;
  }>;
}

export interface RetroArchLegacyBatteryCandidate {
  rawPath: string;
  files: Array<{
    relativePath: string;
    hash: string;
    lastModifiedAt: string;
  }>;
}

export interface CloudSaveOverview extends CloudSaveStateResult {
  localSnapshotSummary: {
    updatedAt: string | null;
    totalSizeBytes: number;
  };
  isAutomaticSyncEnabled: boolean;
  suggestedAction: CloudSaveSyncAction;
  discoveredVariantCount: number;
  unresolvedRemoteVariantCount: number;
  unconfiguredCustomPathCount: number;
  warnings: UserLocationCoverage[];
}

export type CloudSaveAutomaticSyncMode = "disabled" | "legacy" | "v2";

export interface CloudSaveAutomaticSyncModeChangedEvent {
  gameId: CloudSaveGameId;
  mode: CloudSaveAutomaticSyncMode;
}

export type CloudSaveV2FileComparisonStatus =
  | "unchanged"
  | "modified"
  | "local-only"
  | "remote-only";

export interface CloudSaveV2FileBase extends CloudSaveFileIdentity {
  sizeBytes: number;
  lastModifiedAt: string | null;
  userLabel: string;
  displayName?: string;
}

export interface CloudSaveV2LocalFile extends CloudSaveV2FileBase {
  source: "local";
  absolutePath: string;
}

export interface CloudSaveV2RemoteFile extends CloudSaveV2FileBase {
  source: "remote";
}

export type CloudSaveV2File = CloudSaveV2LocalFile | CloudSaveV2RemoteFile;

export interface CloudSaveV2FileSourceBase {
  fileCount: number;
  totalSizeBytes: number;
  files: CloudSaveV2File[];
}

export interface CloudSaveV2LocalFileSource extends CloudSaveV2FileSourceBase {
  kind: "local";
  files: CloudSaveV2LocalFile[];
}

export interface CloudSaveV2ActiveSnapshotFileSource
  extends CloudSaveV2FileSourceBase {
  kind: "active-snapshot";
  snapshotId: string;
  version: number;
  updatedAt: string;
  files: CloudSaveV2RemoteFile[];
}

export type CloudSaveV2FileSource =
  | CloudSaveV2LocalFileSource
  | CloudSaveV2ActiveSnapshotFileSource;

export interface CloudSaveV2FileComparison extends CloudSaveFileIdentity {
  status: CloudSaveV2FileComparisonStatus;
  local: CloudSaveV2LocalFile | null;
  remote: CloudSaveV2RemoteFile | null;
}

export interface CloudSaveV2FileDetails {
  state: CloudSaveState;
  local: CloudSaveV2LocalFileSource;
  activeSnapshot: CloudSaveV2ActiveSnapshotFileSource | null;
  customPaths: CloudSaveCustomPath[];
  emulatorDestinations?: Array<{
    rawPath: string;
    kind: "save" | "state";
    pathHint: string | null;
    selectedPath: string | null;
    fileCount: number;
    status: "pending" | "bound" | "unavailable";
  }>;
  unresolvedCustomPaths: CloudSaveUnresolvedCustomPath[];
  comparisons: CloudSaveV2FileComparison[];
  variants: Array<{
    variantId: string;
    userLabel: string;
    fileCount: number;
    conflictCount: number;
    active: boolean;
    warningCodes: string[];
  }>;
  unresolvedRemoteVariantCount: number;
}

export type CloudSaveSyncTrigger =
  | "manual"
  | "environment-changed"
  | "game-page-open"
  | "custom-path-rebind"
  | "pre-launch"
  | "post-exit";

export type CloudSaveSyncAction =
  | "none"
  | "upload"
  | "restore"
  | "merge"
  | "conflict";

export type CloudSaveConflictResolution = "keep-local" | "keep-remote";

export interface SyncGameCloudSaveResult {
  trigger: CloudSaveSyncTrigger;
  action: CloudSaveSyncAction;
  initialState: CloudSaveState;
  finalState: CloudSaveState;
  remoteHash?: string | null;
  environmentId?: string;
}

export type SyncCloudSaveOnGamePageResult =
  | {
      accepted: false;
      reason: "game-running";
    }
  | {
      accepted: true;
      result: SyncGameCloudSaveResult | null;
    };

export type CloudSaveAutomaticSyncTrigger = Exclude<
  CloudSaveSyncTrigger,
  "manual" | "custom-path-rebind"
>;

export type CloudSaveAutomaticSyncEvent =
  | {
      gameId: CloudSaveGameId;
      trigger: CloudSaveAutomaticSyncTrigger;
      status: "progress";
      progress: CloudSaveSyncProgressPayload;
    }
  | {
      gameId: CloudSaveGameId;
      trigger: CloudSaveAutomaticSyncTrigger;
      status: "completed" | "conflict" | "cancelled";
      result?: SyncGameCloudSaveResult;
    }
  | {
      gameId: CloudSaveGameId;
      trigger: CloudSaveAutomaticSyncTrigger;
      status: "failed";
      errorCode?: string;
    };

export type CloudSaveSyncProgressStage =
  | "analyzing"
  | "uploading"
  | "restoring"
  | "completed"
  | "conflict";

export interface CloudSaveSyncProgressPayload {
  gameId: CloudSaveGameId;
  stage: CloudSaveSyncProgressStage;
  processedFiles: number;
  totalFiles: number;
}
