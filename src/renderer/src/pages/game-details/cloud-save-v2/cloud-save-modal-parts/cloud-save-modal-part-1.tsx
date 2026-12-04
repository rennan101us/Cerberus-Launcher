import { ArrowClockwiseIcon, CircleNotchIcon, CloudArrowDownIcon, CloudArrowUpIcon, CloudIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import Skeleton, { SkeletonTheme } from "react-loading-skeleton";
import type { CloudSaveConflictResolution, CloudSaveOverview, CloudSaveSyncProgressPayload, EmulatorDiscIdentityStatus } from "@types";
import { type DiscCloudSaveEmulatorProvider } from "@shared";
import { Button } from "@renderer/components";
import { type EmulatorConfigCheckStatus } from "../emulator-config-presentation";
import type { RetroArchExecutableStatus } from "../retroarch-executable-status";
import { getCloudSaveOperationPresentation, type CloudSavePanelAction } from "../cloud-save-presentation";

export interface CloudSavePanelProps {
  active?: boolean;
  showLaunchConflictWarning: boolean;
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
  isAutomaticSyncEnabled: boolean | null;
  hasError: boolean;
  emulatorConfigStatus?: EmulatorConfigCheckStatus | null;
  onRetryEmulatorConfig: () => void;
  discStatus?: EmulatorDiscIdentityStatus | null;
  discIdentityError?: boolean;
  onRetryDiscIdentity: () => void;
  onConfigureEmulator: () => void;
  errorMessageKey:
    | "cloud_save_v2_load_error"
    | "cloud_save_v2_sync_error"
    | null;
  progress: CloudSaveSyncProgressPayload | null;
  onSync: () => void;
  onOpenFileBrowser: () => void;
  onSelectExecutable: () => void;
  onAutomaticSyncChange: (enabled: boolean) => Promise<void>;
  onResolveConflict: (resolution: CloudSaveConflictResolution) => void;
}

export interface CloudSaveModalProps extends Omit<CloudSavePanelProps, "active"> {
  visible: boolean;
  onClose: () => void;
}

export interface CloudSaveSyncActionProps {
  action: CloudSavePanelAction;
  isLoading: boolean;
  isSyncing: boolean;
  isGameRunning: boolean;
  progress: CloudSaveSyncProgressPayload | null;
  onSync: () => void;
  onOpenFileBrowser: () => void;
  onResolveConflict: (resolution: CloudSaveConflictResolution) => void;
}

export function CloudSaveSnapshotSkeleton({ label }: Readonly<{ label: string }>) {
  return (
    <section
      className="cloud-save-v2__active-snapshot"
      aria-busy="true"
      aria-label={label}
    >
      <SkeletonTheme baseColor="#1c1c1c" highlightColor="#444">
        <article className="cloud-save-v2__snapshot cloud-save-v2__snapshot--active cloud-save-v2__snapshot--skeleton">
          <div className="cloud-save-v2__snapshot-header">
            <Skeleton width={120} height={16} />
            <Skeleton width={82} height={22} borderRadius={999} />
          </div>
          <div className="cloud-save-v2__snapshot-metadata">
            <Skeleton width={112} height={14} />
            <Skeleton width={128} height={14} />
          </div>
          <div className="cloud-save-v2__action-area cloud-save-v2__action-area--with-snapshot">
            <Skeleton height={40} borderRadius={4} />
          </div>
        </article>
      </SkeletonTheme>
    </section>
  );
}

export const getSyncActionIcon = (
  icon: Extract<CloudSavePanelAction, { kind: "sync" }>["icon"]
) => {
  if (icon === "upload") return <CloudArrowUpIcon size={20} />;
  if (icon === "restore") return <CloudArrowDownIcon size={20} />;
  return <CloudIcon size={20} />;
};

export function CloudSaveSyncAction({
  action,
  isLoading,
  isSyncing,
  isGameRunning,
  progress,
  onSync,
  onOpenFileBrowser,
  onResolveConflict,
}: Readonly<CloudSaveSyncActionProps>) {
  const { t } = useTranslation("game_details");

  if (isSyncing) {
    const operation = getCloudSaveOperationPresentation(progress);
    const progressFileCount = operation.fileCount
      ? t("cloud_save_v2_progress_file_count", operation.fileCount)
      : null;

    return (
      <Button className="cloud-save-v2__sync-button" disabled>
        <CircleNotchIcon className="cloud-save-v2__spinner" size={20} />
        <span>{t(operation.labelKey)}</span>
        {progressFileCount && (
          <span className="cloud-save-v2__sync-file-count">
            · {progressFileCount}
          </span>
        )}
      </Button>
    );
  }

  switch (action.kind) {
    case "conflict":
      return (
        <div className="cloud-save-v2__conflict-actions">
          <Button
            onClick={() => onResolveConflict("keep-local")}
            disabled={isLoading || isGameRunning}
          >
            <CloudArrowUpIcon size={20} />
            {t("cloud_save_v2_keep_local")}
          </Button>
          <Button
            onClick={() => onResolveConflict("keep-remote")}
            disabled={isLoading || isGameRunning}
          >
            <CloudArrowDownIcon size={20} />
            {t("cloud_save_v2_keep_remote")}
          </Button>
        </div>
      );
    case "details":
      return (
        <Button
          className="cloud-save-v2__sync-button"
          onClick={onOpenFileBrowser}
          disabled={isLoading}
        >
          <FolderOpenIcon size={20} />
          <span>{t(action.labelKey)}</span>
        </Button>
      );
    case "confirm-location":
      return (
        <Button
          className="cloud-save-v2__sync-button"
          onClick={onSync}
          disabled={isLoading || isGameRunning}
        >
          <FolderOpenIcon size={20} />
          <span>{t(action.labelKey)}</span>
        </Button>
      );
    case "verify":
      return (
        <Button
          className="cloud-save-v2__sync-button"
          onClick={onSync}
          disabled={isLoading || isGameRunning}
        >
          <ArrowClockwiseIcon size={20} />
          <span>{t(action.labelKey)}</span>
        </Button>
      );
    case "sync":
      return (
        <Button
          className="cloud-save-v2__sync-button"
          onClick={onSync}
          disabled={isLoading || isGameRunning}
        >
          {getSyncActionIcon(action.icon)}
          <span>{t(action.labelKey)}</span>
        </Button>
      );
    case "none":
      return null;
  }
}
