import type { NxDependencyStatus, NxProdKeysInfo, NxReposStatus, NxResolvedPaths, NxStorageStats } from "@types";

export const NXNATIVE_PRIMARY_FOCUS_ID = "settings-nxnative-detect-keys";

export interface NxSettingsSnapshot {
  paths: NxResolvedPaths | null;
  repos: NxReposStatus | null;
  prodKeys: NxProdKeysInfo | null;
  deps: NxDependencyStatus[];
  storage: NxStorageStats | null;
}

export const nxSnapshotCache: NxSettingsSnapshot = {
  paths: null,
  repos: null,
  prodKeys: null,
  deps: [],
  storage: null,
};

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
