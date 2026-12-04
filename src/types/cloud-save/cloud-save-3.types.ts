import type { CloudSaveSyncProgressPayload, SnapshotVariant, RestoreManifestFile, CloudSaveFileIdentity, SnapshotFile, CloudSaveStateMetadata } from "./cloud-save-2.types";
import type { CloudSavePathContext, CloudSaveRule, CloudSaveGameId, UserLocationCoverage, LocalResolutionBindings, LocalFileHashCacheEntry } from "./cloud-save-1.types";

export interface CloudSaveSyncIpcProgressPayload
  extends CloudSaveSyncProgressPayload {
  operationId: string;
}

export interface ResolveRestoreTargetsInput
  extends Omit<CloudSavePathContext, "storeUserContext"> {
  approvedRules: Array<
    Pick<
      CloudSaveRule,
      "kind" | "rawPath" | "source" | "preferredPath" | "when"
    >
  >;
  variants: SnapshotVariant[];
  files: RestoreManifestFile[];
}

export type RestorePlanActionKind = "skip-identical" | "create" | "replace";

export interface ResolvedRestoreTarget extends RestoreManifestFile {
  targetPath: string;
  restoreRootPath: string;
  action: RestorePlanActionKind;
  observedHash?: string;
  observedSizeBytes?: number;
  observedLastModifiedAt?: string;
}

export type BlockedRestoreReason =
  | "blocked-user-not-found"
  | "blocked-user-ambiguous"
  | "blocked-rule-unavailable"
  | "blocked-relative-path-incomplete"
  | "blocked-target-outside-root"
  | "blocked-target-ambiguous"
  | "blocked-emulator-destination-unavailable"
  | "foreign-environment";

export interface BlockedRestoreFile extends RestoreManifestFile {
  reason: BlockedRestoreReason;
}

export interface ResolveRestoreTargetsResult {
  actions: ResolvedRestoreTarget[];
  blocked: BlockedRestoreFile[];
  deferred: BlockedRestoreFile[];
}

export interface RestoreDownloadUrlFile extends RestoreManifestFile {
  downloadUrl: string;
}

export interface DownloadedRestoreFile extends RestoreManifestFile {
  tempPath: string;
}

export interface VerifyDownloadedRestoreFileInput {
  tempPath: string;
  expectedHash: string;
}

export type VerifyDownloadedRestoreFileResult =
  | { ok: true }
  | { ok: false; reason: "hash_mismatch" };

export interface ShouldSkipRestoreFileInput {
  localPath: string;
  expectedHash: string;
}

export interface RestoreTargetIdentity extends CloudSaveFileIdentity {
  targetPath: string;
  restoreRootPath: string;
  lastModifiedAt: string;
}

export type ReplaceRestoreTarget =
  | (RestoreTargetIdentity & {
      action: "restore";
      tempPath: string;
      expectedHash: string;
    })
  | (RestoreTargetIdentity & {
      action: "skip";
      expectedHash: string;
    });

export interface RestoreResultFile extends RestoreTargetIdentity {}

export interface RestoreSkippedFile extends RestoreTargetIdentity {
  reason: "already_matches_expected_state";
}

export interface RestoreFailedFile extends RestoreTargetIdentity {
  reason: "failed_to_replace_target" | "restore_rolled_back";
}

export interface RestoreMetadataFailure {
  path: string;
  kind: "file" | "directory";
  reason:
    | "invalid-last-modified-at"
    | "target-outside-restore-root"
    | "failed-to-read-original-mtime"
    | "failed-to-set-mtime"
    | "failed-to-restore-mtime-during-rollback";
}

export interface ReplaceRestoreTargetsResult {
  restoredFiles: RestoreResultFile[];
  skippedFiles: RestoreSkippedFile[];
  failedFiles: RestoreFailedFile[];
  metadataFailures: RestoreMetadataFailure[];
  updatedDirectoryCount: number;
}

export interface DeleteLocalSaveTarget extends CloudSaveFileIdentity {
  targetPath: string;
  restoreRootPath: string;
  expectedHash: string;
  expectedSizeBytes: number;
}

export interface DeleteLocalSaveTargetsResult {
  deletedFiles: CloudSaveFileIdentity[];
  deletedDirectories: string[];
  cleanupFailureCount: number;
}

export interface RestoreRemoteSnapshotResult {
  ok: boolean;
  partial: boolean;
  restoredFiles: number;
  skippedFiles: number;
  failedFiles: number;
  metadataFailedPaths: number;
  blockedFiles: number;
  unresolvedRemoteEntryIds: string[];
}

export type RestoreProgressStage =
  | "starting"
  | "resolving"
  | "checking"
  | "downloading"
  | "verifying"
  | "applying_restore"
  | "completed";

export interface RestoreProgressPayload {
  gameId: CloudSaveGameId;
  stage: RestoreProgressStage;
  processedFiles: number;
  totalFiles: number;
}

export interface LocalGameSnapshotFile extends SnapshotFile {}

export interface LocalGameSnapshot {
  gameId: CloudSaveGameId;
  manifestKey?: string | null;
  ruleSourceRevision: string;
  discoveryEngineVersion: number;
  coverage: UserLocationCoverage[];
  variants: SnapshotVariant[];
  fileCount: number;
  totalSizeBytes: number;
  files: LocalGameSnapshotFile[];
}

export interface LocalGameSnapshotWithHash extends LocalGameSnapshot {
  aggregateHash: string;
}

export interface LocalGameSnapshotSourceFile extends CloudSaveFileIdentity {
  ruleId: string;
  absolutePath: string;
  hash: string;
  sizeBytes: number;
  lastModifiedAt: string;
  localBindings: LocalResolutionBindings;
  confidence: "authoritative" | "exact" | "inferred";
  provenance: string[];
  stateMetadata?: CloudSaveStateMetadata;
}

export interface LocalGameSnapshotPipelineResult
  extends LocalGameSnapshotWithHash {
  sourceFiles: LocalGameSnapshotSourceFile[];
}

export interface LocalGameSnapshotContext
  extends LocalGameSnapshotPipelineResult {
  environmentId: string;
  pathContext: CloudSavePathContext;
  customPathRawPaths: string[];
}

export interface NativeLocalGameSnapshotPipelineResult
  extends LocalGameSnapshotPipelineResult {
  hashCache: LocalFileHashCacheEntry[];
}

export interface PrepareSnapshotRequest extends CloudSaveGameId {
  recompilationSlug?: string;
  platform: CloudSavePathContext["platform"];
  hostname?: string;
  snapshotHash: string;
  baseVersion: number;
  retroArchFormatVersion?: 2;
  customPathRawPaths: string[];
  variants: SnapshotVariant[];
  files: SnapshotFile[];
}

export interface PrepareSnapshotFileIdentity extends CloudSaveFileIdentity {
  status: "skip" | "upload";
}

export type PrepareSnapshotFile =
  | (PrepareSnapshotFileIdentity & { status: "skip" })
  | (PrepareSnapshotFileIdentity & {
      status: "upload";
      uploadUrl: string;
      requiredHeaders: {
        "Content-Length": string;
        "x-amz-checksum-sha256": string;
      };
    });

export interface PrepareSnapshotResponse {
  pendingSnapshotId: string;
  snapshotHash: string;
  files: PrepareSnapshotFile[];
}

export interface CommitSnapshotRequest {
  pendingSnapshotId: string;
}

export interface CloudSaveUploadProgress {
  completedFiles: number;
  totalFiles: number;
  completedBytes: number;
  totalBytes: number;
  currentFile: string | null;
}

export interface UploadLocalGameSnapshotResult {
  pendingSnapshotId: string | null;
  uploadedFiles: number;
  skippedFiles: number;
}

export interface CommitSnapshotResponse {
  snapshotId: string;
  version: number;
  fileCount: number;
  totalSizeBytes: number;
  aggregateHash: string;
}

export interface RemoteGameSnapshot {
  id: string;
  version: number;
  fileCount: number;
  totalSizeBytes: number;
  aggregateHash: string;
}

export interface CloudSaveSyncAnchorEntry extends CloudSaveFileIdentity {
  hash: string;
  sizeBytes: number;
  stateMetadata?: CloudSaveStateMetadata;
}
