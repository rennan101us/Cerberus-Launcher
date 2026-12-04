import { type ReactNode } from "react";
import type { CloudSaveState, CloudSaveSyncProgressPayload, CloudSaveV2FileDetails, GameShop, SyncGameCloudSaveResult } from "@types";
import { type CloudSaveV2FileTreeRoot } from "../cloud-save-v2-file-tree";

export type EmulatorDestination = NonNullable<
  CloudSaveV2FileDetails["emulatorDestinations"]
>[number];

export const getCustomPathSelectionError = (error: unknown) => {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("cloud_save_custom_path_empty")) {
    return "empty" as const;
  }
  if (message.includes("cloud_save_custom_path_environment_unavailable")) {
    return "environment" as const;
  }
  if (message.includes("cloud_save_custom_path_foreign_environment")) {
    return "wine-environment" as const;
  }
  if (message.includes("cloud_save_custom_path_unreadable")) {
    return "unreadable" as const;
  }
  if (message.includes("cloud_save_custom_path_custom_location_overlap")) {
    return "custom" as const;
  }
  if (message.includes("cloud_save_custom_path_mapped_location_overlap")) {
    return "mapped" as const;
  }
  if (message.includes("cloud_save_custom_path_remote_target_overlap")) {
    return "remote-target" as const;
  }
  return null;
};

export const getCustomPathErrorTranslationKeys = (
  wasAdded: boolean,
  selectionError: ReturnType<typeof getCustomPathSelectionError>
) => {
  if (wasAdded) {
    return {
      title: "cloud_save_v2_custom_path_sync_error_title",
      description: "cloud_save_v2_custom_path_sync_error_description",
    };
  }
  if (selectionError === "empty") {
    return {
      title: "cloud_save_v2_custom_path_empty_error_title",
      description: "cloud_save_v2_custom_path_empty_error_description",
    };
  }
  if (selectionError === "mapped") {
    return {
      title: "cloud_save_v2_custom_path_mapped_overlap_error_title",
      description: "cloud_save_v2_custom_path_mapped_overlap_error_description",
    };
  }
  if (selectionError === "environment") {
    return {
      title: "cloud_save_v2_custom_path_environment_error_title",
      description: "cloud_save_v2_custom_path_environment_error_description",
    };
  }
  if (selectionError === "wine-environment") {
    return {
      title: "cloud_save_v2_custom_path_wine_environment_error_title",
      description:
        "cloud_save_v2_custom_path_wine_environment_error_description",
    };
  }
  if (selectionError === "unreadable") {
    return {
      title: "cloud_save_v2_custom_path_read_error_title",
      description: "cloud_save_v2_custom_path_read_error_description",
    };
  }
  if (selectionError === "custom") {
    return {
      title: "cloud_save_v2_custom_path_custom_overlap_error_title",
      description: "cloud_save_v2_custom_path_custom_overlap_error_description",
    };
  }
  if (selectionError === "remote-target") {
    return {
      title: "cloud_save_v2_custom_path_remote_target_overlap_error_title",
      description:
        "cloud_save_v2_custom_path_remote_target_overlap_error_description",
    };
  }
  return {
    title: "cloud_save_v2_custom_path_error_title",
    description: "cloud_save_v2_custom_path_error_description",
  };
};

export interface CloudSaveV2FileBrowserModalProps {
  visible: boolean;
  objectId: string;
  shop: GameShop;
  overviewState: CloudSaveState | null;
  details: CloudSaveV2FileDetails | null;
  isLoading: boolean;
  hasError: boolean;
  isGameRunning: boolean;
  isSyncing: boolean;
  progress: CloudSaveSyncProgressPayload | null;
  onRetry: () => void | Promise<void>;
  onSyncAfterCustomPathAdded: () => Promise<SyncGameCloudSaveResult>;
  onRemoveTrackedCustomPath: (rawPath: string) => Promise<void>;
  onRequestCustomPathRebind: (rawPath: string) => Promise<void>;
  onClose: () => void;
}

export interface CloudSaveV2FileContentProps {
  details: CloudSaveV2FileDetails;
  isConflict: boolean;
  comparisonRoots: CloudSaveV2FileTreeRoot[];
  localRoots: CloudSaveV2FileTreeRoot[];
  isLoading: boolean;
  actionsDisabled: boolean;
  addCustomPathButton: ReactNode;
  onRetry: () => void | Promise<void>;
  onOpenFolder: (path: string) => void;
  onRebindCustomPath: (rawPath: string) => void;
  onRemoveCustomPath: (rawPath: string) => void;
}
