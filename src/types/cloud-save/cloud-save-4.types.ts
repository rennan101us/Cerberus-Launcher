import type { CloudSaveSyncAnchorEntry, LocalGameSnapshotFile } from "./cloud-save-3.types";
import type { SnapshotFile, SnapshotVariant } from "./cloud-save-2.types";

export interface CloudSaveSyncAnchor {
  schemaVersion: 4;
  environmentId: string;
  baseSnapshotId: string;
  baseVersion: number;
  baseAggregateHash: string;
  entries: CloudSaveSyncAnchorEntry[];
  unresolvedRemoteEntryIds: string[];
  updatedAt: string;
}

export type CloudSaveMergeConflict = {
  entryId: string;
  local: LocalGameSnapshotFile | null;
  remote: SnapshotFile | null;
};

export interface CloudSaveMergeResult {
  variants: SnapshotVariant[];
  files: SnapshotFile[];
  conflicts: CloudSaveMergeConflict[];
  restoreEntryIds: string[];
  deleteRemoteEntryIds: string[];
  deleteLocalEntryIds: string[];
  unresolvedRemoteEntryIds: string[];
  partial: boolean;
}
