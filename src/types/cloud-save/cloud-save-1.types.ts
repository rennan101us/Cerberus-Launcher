import type { GameShop } from "../game.types";
import type { SyncGameCloudSaveResult, CloudSaveFileIdentity, SnapshotVariant } from "./cloud-save-2.types";

export interface CloudSaveGameId {
  shop: GameShop;
  objectId: string;
}

export interface CloudSaveRuleCondition {
  os?: string;
  store?: string;
}

export interface CloudSaveRule {
  ruleId: string;
  kind: string;
  rawPath: string;
  source: string;
  tags: string[];
  when: CloudSaveRuleCondition[];
  /**
   * Local-only binding for an explicitly approved custom path. It is never
   * included in the remote snapshot identity.
   */
  preferredPath?: string;
}

export type CloudSaveCustomPathPlatform = "windows" | "linux" | "mac";

export interface CloudSaveCustomPath {
  rawPath: string;
  path: string;
  platform: CloudSaveCustomPathPlatform;
  storeUserId?: string;
  kind?: "file" | "dir";
}

export type CloudSaveUnresolvedCustomPathState =
  | "recoverable"
  | "needs-confirmation"
  | "invalid";

export type CloudSaveUnresolvedCustomPathReason =
  | "environment-unavailable"
  | "wine-prefix-unavailable"
  | "wine-profile-unavailable"
  | "account-selection-required"
  | "legacy"
  | "foreign-platform"
  | "unregistered"
  | "mapped-location-overlap"
  | "custom-location-overlap"
  | "invalid";

export interface CloudSaveUnresolvedCustomPath {
  rawPath: string;
  pathHint: string | null;
  kind?: "file" | "dir";
  state: CloudSaveUnresolvedCustomPathState;
  reason: CloudSaveUnresolvedCustomPathReason;
  registered: boolean;
}

export interface CloudSaveCustomPathBindings {
  ready: CloudSaveCustomPath[];
  unresolved: CloudSaveUnresolvedCustomPath[];
}

export interface CheckCloudSaveCustomPathOverlapInput
  extends Omit<CloudSavePathContext, "storeUserContext"> {
  rules: CloudSaveRule[];
  selectedPath: string;
  remoteRelativePaths: string[];
}

export type CloudSaveCustomPathOverlapReason =
  | "mapped-location-overlap"
  | "custom-location-overlap"
  | "remote-target-mapped";

export interface CheckCloudSaveCustomPathOverlapResult {
  hasOverlap: boolean;
  reason?: CloudSaveCustomPathOverlapReason;
  conflictingRawPath?: string;
}

export interface SelectCloudSaveCustomPathResult {
  canceled: boolean;
  customPath?: CloudSaveCustomPath;
}

export interface CloudSaveCustomPathApproval {
  id: string;
  gameId: CloudSaveGameId;
  purpose: "pre-launch" | "manual-sync" | "custom-path-rebind";
  rawPath: string;
  kind?: "file" | "dir";
  suggestedPath: string | null;
  selectedPath: string | null;
  canUseSuggestedPath: boolean;
  fileCount: number;
  totalSizeBytes: number;
  files: CloudSaveCustomPathApprovalFile[];
  snapshotId: string | null;
  snapshotVersion: number | null;
}

export interface CloudSaveCustomPathApprovalFile {
  name: string;
  relativePath: string;
  sizeBytes: number;
  lastModifiedAt: string;
}

export interface SelectCloudSaveCustomPathApprovalResult {
  canceled: boolean;
  approval: CloudSaveCustomPathApproval;
}

export interface ConfirmCloudSaveCustomPathApprovalResult {
  pendingApproval: CloudSaveCustomPathApproval | null;
}

export interface ConfirmCloudSaveCustomPathRebindApprovalResult {
  rawPath: string;
}

export type CloudSaveModalSyncResult =
  | {
      status: "approval-required";
      approval: CloudSaveCustomPathApproval;
    }
  | {
      status: "completed";
      result: SyncGameCloudSaveResult;
    };

export interface RecompilationSaveRule {
  rawPath: string;
  kind: "dir" | "file";
  tags: string[];
  when: CloudSaveRuleCondition[];
  preferredPath?: string;
}

export interface GetSaveRulesForGameInput extends CloudSaveGameId {
  title?: string;
  remoteId?: string;
  userDataPath: string;
  sourceUrl?: string;
  recompilationRules?: RecompilationSaveRule[];
}

export interface GameSaveRules {
  gameId: CloudSaveGameId;
  manifestKey?: string | null;
  ruleSourceRevision: string;
  rules: CloudSaveRule[];
}

export interface KnownStoreAccount {
  store: string;
  steamId64?: string;
  accountId32?: string;
  source:
    | "active-login"
    | "known-login"
    | "userdata-folder"
    | "remote-snapshot";
}

export interface StoreUserContext {
  active?: KnownStoreAccount;
  known: KnownStoreAccount[];
}

export interface StoreUserIdentity {
  kind: "default" | "folder-profile";
  store: string;
  steamId64?: string;
  accountId32?: string;
  concreteFolderId: string;
  source: "folder-match" | "unbound-rule";
  authority: "inferred" | "literal";
}

export interface PortableStoreUserIdentity {
  kind: "default" | "folder-profile";
  store: string;
  steamId64?: string;
  accountId32?: string;
  concreteFolderId: string;
}

export interface PortableBindings {
  store: string;
  storeGameId: string;
  storeUser: PortableStoreUserIdentity;
}

export interface LocalResolutionBindings {
  environmentId: string;
  rootId: string;
  prefixGenerationId?: string;
  concreteUserSegment: string;
  concretePath: string;
}

export interface UserLocationCoverage {
  candidateId: string;
  ruleId: string;
  variantId?: string;
  rawPath?: string;
  relativePath?: string;
  selectedRoot: boolean;
  authority: "authoritative" | "exact" | "inferred";
  outcome:
    | "scanned"
    | "confirmed-missing"
    | "partial"
    | "failed"
    | "unresolved"
    | "foreign-environment";
  enumeratedCompletely: boolean;
  warningCodes: string[];
}

export interface BuildLocalGameSnapshotPipelineInput
  extends CloudSavePathContext {
  title?: string;
  remoteId?: string;
  userDataPath: string;
  sourceUrl?: string;
  environmentId: string;
  hashCache: LocalFileHashCacheEntry[];
  extraRules?: CloudSaveRule[];
  recompilationRules?: RecompilationSaveRule[];
}

export interface DiscoveredLocalSaveFile extends CloudSaveFileIdentity {
  ruleId: string;
  absolutePath: string;
  localBindings: LocalResolutionBindings;
  confidence: "authoritative" | "exact" | "inferred";
  provenance: string[];
}

export interface BuildLocalGameSnapshotInput {
  gameId: CloudSaveGameId;
  manifestKey?: string;
  ruleSourceRevision: string;
  discoveryEngineVersion: number;
  coverage: UserLocationCoverage[];
  variants: SnapshotVariant[];
  files: DiscoveredLocalSaveFile[];
  hashCache: LocalFileHashCacheEntry[];
}

export interface LocalFileHashCacheEntry {
  absolutePath: string;
  sizeBytes: number;
  lastModifiedAt: string;
  hash: string;
  algorithm?: "sha256";
}

export interface CloudSavePathContext extends CloudSaveGameId {
  platform: "windows" | "linux" | "mac";
  homeDir: string;
  documentsDir?: string;
  appDataDir?: string;
  executablePath?: string;
  winePrefixPath?: string;
  steamPath?: string;
  storeUserContext: StoreUserContext;
}
