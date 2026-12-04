import type { CloudSaveV2FileComparisonStatus } from "@types";
import type { CloudSaveV2FileTreeDirectory, CloudSaveV2FileTreeRoot } from "../cloud-save-v2-file-tree";

export interface CloudSaveV2FileTreeViewProps {
  roots: CloudSaveV2FileTreeRoot[];
  mode: "local" | "comparison";
  onOpenFolder: (path: string) => void;
  onRebindCustomPath: (rawPath: string) => void;
  onRemoveCustomPath: (rawPath: string) => void;
  customPathActionsDisabled: boolean;
}

export const statusTranslationKey: Record<CloudSaveV2FileComparisonStatus, string> = {
  unchanged: "cloud_save_v2_file_unchanged",
  modified: "cloud_save_v2_file_modified",
  "local-only": "cloud_save_v2_file_local_only",
  "remote-only": "cloud_save_v2_file_remote_only",
};

export const TREE_LEVEL_INDENT_PX = 24;

export const TREE_ROW_PADDING_PX = 8;

export const CUSTOM_PATH_STATUS_TOOLTIP_ID = "cloud-save-v2-custom-path-status";

export const getRootIdsFromFingerprint = (fingerprint: string) =>
  fingerprint ? fingerprint.split("\u0000") : [];

export const getRemoteBranchName = (
  node: CloudSaveV2FileTreeRoot | CloudSaveV2FileTreeDirectory,
  unresolvedDisplayName: string,
  hasUnresolvedCustomPath: boolean
) => {
  if (node.type !== "root") return node.name;
  if (hasUnresolvedCustomPath) return unresolvedDisplayName;
  return node.rawPath;
};
