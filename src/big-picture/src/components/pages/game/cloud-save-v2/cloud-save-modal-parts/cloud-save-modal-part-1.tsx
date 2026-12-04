import { ArrowClockwiseIcon, CloudArrowDownIcon, CloudArrowUpIcon, CloudIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { type ReactNode } from "react";
import { type EmulatorConfigCheckStatus } from "@renderer/pages/game-details/cloud-save-v2/emulator-config-presentation";
import type { RetroArchExecutableStatus } from "@renderer/pages/game-details/cloud-save-v2/retroarch-executable-status";
import { type DiscCloudSaveEmulatorProvider } from "@shared";
import type { CloudSaveConflictResolution, CloudSaveOverview, CloudSaveSyncProgressPayload, CloudSaveV2FileDetails, EmulatorDiscIdentityStatus } from "@types";

export const GENERAL_REGION_ID = "big-picture-cloud-save-general";

export const BIG_PICTURE_CLOUD_SAVE_TOGGLE_BUTTON_ID =
  "big-picture-cloud-save-toggle";

export const PRIMARY_ACTION_ID = "big-picture-cloud-save-primary-action";

export const KEEP_LOCAL_ID = "big-picture-cloud-save-keep-local";

export const USE_CLOUD_ID = "big-picture-cloud-save-use-cloud";

export const TOGGLE_ICON_SIZE = 30;

export const LOADING_ICON_SIZE = 26;

export const CLOUD_ACTION_ICON_SIZE = 24;

export const INLINE_STATUS_ICON_SIZE = 22;

export const NOTICE_ICON_SIZE = 20;

export const SNAPSHOT_METADATA_ICON_SIZE = 16;

export interface BigPictureCloudSavePanelProps {
  showLaunchConflictWarning: boolean;
  stealFocusOnActionAppear?: boolean;
  overview: CloudSaveOverview | null;
  isLoading: boolean;
  isSyncing: boolean;
  isGameRunning: boolean;
  hasExecutablePath: boolean;
  requiresRom: boolean;
  discProvider: DiscCloudSaveEmulatorProvider | null;
  retroArchExecutableStatus?: RetroArchExecutableStatus | null;
  onRetryRetroArchExecutable: () => void;
  onConfigureRetroArch: () => void;
  emulatorConfigStatus?: EmulatorConfigCheckStatus | null;
  onRetryEmulatorConfig: () => void;
  onConfigureEmulator: () => void;
  discStatus?: EmulatorDiscIdentityStatus | null;
  discIdentityError?: boolean;
  onRetryDiscIdentity: () => void;
  hasError: boolean;
  errorMessageKey:
    | "cloud_save_v2_load_error"
    | "cloud_save_v2_sync_error"
    | null;
  progress: CloudSaveSyncProgressPayload | null;
  onSync: () => void;
  onSelectExecutable: () => void;
  onAutomaticSyncChange: (enabled: boolean) => Promise<void>;
  onResolveConflict: (resolution: CloudSaveConflictResolution) => void;
  emulatorDestinations?: CloudSaveV2FileDetails["emulatorDestinations"];
  onSelectEmulatorDestination?: (
    rawPath: string,
    kind: "save" | "state"
  ) => void;
  onRemoveEmulatorDestination?: (
    rawPath: string,
    kind: "save" | "state"
  ) => void;
  isBindingEmulatorDestination?: boolean;
}

export interface BigPictureCloudSaveModalProps extends BigPictureCloudSavePanelProps {
  visible: boolean;
  onClose: () => void;
}

export function getActionIcon(icon: string | undefined): ReactNode {
  switch (icon) {
    case "upload":
      return <CloudArrowUpIcon size={CLOUD_ACTION_ICON_SIZE} />;
    case "restore":
      return <CloudArrowDownIcon size={CLOUD_ACTION_ICON_SIZE} />;
    case "cloud":
      return <CloudIcon size={CLOUD_ACTION_ICON_SIZE} />;
    case "folder":
      return <FolderOpenIcon size={CLOUD_ACTION_ICON_SIZE} />;
    default:
      return <ArrowClockwiseIcon size={CLOUD_ACTION_ICON_SIZE} />;
  }
}
