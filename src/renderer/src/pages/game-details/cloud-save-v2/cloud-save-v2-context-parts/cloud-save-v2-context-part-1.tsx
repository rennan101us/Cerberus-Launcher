import { createContext, useContext } from "react";
import { type DiscCloudSaveEmulatorProvider } from "@shared";
import type { CloudSaveConflictResolution, CloudSaveCustomPathApproval, CloudSaveOverview, EmulatorDiscIdentityStatus, CloudSaveSyncProgressPayload, GameShop, LibraryGame } from "@types";
import { type EmulatorConfigCheckStatus } from "../emulator-config-presentation";
import { type RetroArchExecutableStatus } from "../retroarch-executable-status";

export interface CloudSaveV2ContextValue {
  overview: CloudSaveOverview | null;
  isAutomaticSyncEnabled: boolean | null;
  isRefreshing: boolean;
  isSyncing: boolean;
  isGameRunning: boolean;
  hasError: boolean;
  errorMessageKey:
    | "cloud_save_v2_load_error"
    | "cloud_save_v2_sync_error"
    | null;
  progress: CloudSaveSyncProgressPayload | null;
  hasExecutablePath: boolean;
  requiresRom: boolean;
  discProvider: DiscCloudSaveEmulatorProvider | null;
  retroArchExecutableStatus: RetroArchExecutableStatus | null;
  retryRetroArchExecutable: () => void;
  openRetroArchSettings: () => void;
  emulatorConfigStatus: EmulatorConfigCheckStatus | null;
  retryEmulatorConfig: () => void;
  discStatus: EmulatorDiscIdentityStatus | null;
  discIdentityError: boolean;
  retryDiscIdentity: () => void;
  openEmulatorSettings: () => void;
  canUseCloudSaves: boolean;
  openManager: () => void;
  openFileBrowser: () => void;
  runCloudSaveOperation: (
    resolution?: CloudSaveConflictResolution
  ) => Promise<void>;
  setAutomaticSyncEnabled: (enabled: boolean) => Promise<void>;
  requestConflictResolution: (resolution: CloudSaveConflictResolution) => void;
}

export const cloudSaveV2Context = createContext<CloudSaveV2ContextValue | null>(null);

export type CustomPathApprovalError =
  | "generic"
  | "mapped-overlap"
  | "custom-overlap"
  | "remote-target-overlap"
  | "environment-unavailable"
  | "foreign-environment"
  | "unreadable";

export const getCustomPathApprovalError = (
  error: unknown
): CustomPathApprovalError => {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("cloud_save_custom_path_custom_location_overlap")) {
    return "custom-overlap";
  }
  if (message.includes("cloud_save_custom_path_mapped_location_overlap")) {
    return "mapped-overlap";
  }
  if (message.includes("cloud_save_custom_path_remote_target_overlap")) {
    return "remote-target-overlap";
  }
  if (message.includes("cloud_save_custom_path_environment_unavailable")) {
    return "environment-unavailable";
  }
  if (message.includes("cloud_save_custom_path_foreign_environment")) {
    return "foreign-environment";
  }
  if (message.includes("cloud_save_custom_path_unreadable")) {
    return "unreadable";
  }
  return "generic";
};

export const getCustomPathApprovalErrorKey = (
  error: CustomPathApprovalError | null,
  purpose: CloudSaveCustomPathApproval["purpose"] | undefined
) => {
  if (error === "mapped-overlap") {
    return "cloud_save_v2_custom_path_mapped_overlap_error_description";
  }
  if (error === "custom-overlap") {
    return "cloud_save_v2_custom_path_custom_overlap_error_description";
  }
  if (error === "remote-target-overlap") {
    return "cloud_save_v2_custom_path_remote_target_overlap_error_description";
  }
  if (error === "environment-unavailable") {
    return "cloud_save_v2_custom_path_environment_error_description";
  }
  if (error === "foreign-environment") {
    return "cloud_save_v2_custom_path_wine_environment_error_description";
  }
  if (error === "unreadable") {
    return "cloud_save_v2_custom_path_read_error_description";
  }
  if (!error) return null;
  if (purpose === "manual-sync") {
    return "cloud_save_v2_path_approval_manual_sync_error_description";
  }
  if (purpose === "custom-path-rebind") {
    return "cloud_save_v2_custom_path_rebind_error_description";
  }
  return "cloud_save_v2_path_approval_error_description";
};

export const useCloudSaveV2 = () => {
  const context = useContext(cloudSaveV2Context);
  if (!context) {
    throw new Error("useCloudSaveV2 must be used within CloudSaveV2Provider");
  }

  return context;
};

export interface CloudSaveV2ProviderProps {
  children: React.ReactNode;
  objectId: string;
  shop: GameShop;
  game?: LibraryGame | null;
  isGameRunning?: boolean;
}
