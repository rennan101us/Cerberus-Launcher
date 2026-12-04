import type { CloudSaveCustomPathBindings } from "@types";

export interface AnalyzeCloudSaveStateOptions {
  customPathBindings?: CloudSaveCustomPathBindings;
  allowInstallationOwnedCustomPathDeletion?: boolean;
}

export const samePaths = (left: string[], right: string[]) =>
  left.length === right.length &&
  left.every((value, index) => value === right[index]);

export const isUnavailableRestoreEnvironment = (error: unknown) =>
  error instanceof Error &&
  (error.message === "cloud_save_restore_prefix_unresolved" ||
    error.message === "cloud_save_restore_prefix_invalid" ||
    error.message === "cloud_save_restore_profile_unresolved");
