import { useState } from "react";
import { ArrowClockwiseIcon, CircleNotchIcon, CloudIcon, MonitorIcon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { formatBytes } from "@shared";
import { Button } from "@renderer/components";
import { CloudSaveV2FileTreeView } from "../cloud-save-v2-file-tree-view";
import type { CloudSaveV2FileContentProps } from "./cloud-save-v2-file-browser-modal-part-1";

export function CloudSaveV2FileContent({
  details,
  isConflict,
  comparisonRoots,
  localRoots,
  isLoading,
  actionsDisabled,
  addCustomPathButton,
  onRetry,
  onOpenFolder,
  onRebindCustomPath,
  onRemoveCustomPath,
}: Readonly<CloudSaveV2FileContentProps>) {
  const { t } = useTranslation("game_details");
  const [isFileListScrolled, setIsFileListScrolled] = useState(false);

  if (isConflict && details.activeSnapshot) {
    return (
      <div
        className="cloud-save-v2__browser-table-scroll"
        onScroll={(event) =>
          setIsFileListScrolled(event.currentTarget.scrollTop > 0)
        }
      >
        <div
          className={`cloud-save-v2__browser-scroll-shadow cloud-save-v2__browser-scroll-shadow--below-header ${isFileListScrolled ? "cloud-save-v2__browser-scroll-shadow--visible" : ""}`}
        />
        <div className="cloud-save-v2__browser-diff-table">
          <div className="cloud-save-v2__browser-diff-header">
            <span />
            <div className="cloud-save-v2__browser-diff-source-header">
              <MonitorIcon
                size={20}
                className="cloud-save-v2__browser-monitor-icon"
              />
              <strong>{t("cloud_save_v2_local_files")}</strong>
              <span>
                {t("cloud_save_v2_source_summary", {
                  count: details.local.fileCount,
                  size: formatBytes(details.local.totalSizeBytes),
                })}
              </span>
            </div>
            <strong className="cloud-save-v2__browser-diff-status-header">
              {t("cloud_save_v2_status")}
            </strong>
            <div className="cloud-save-v2__browser-diff-source-header">
              <CloudIcon size={20} />
              <strong>{t("cloud_save_v2_remote_files")}</strong>
              <span>
                {t("cloud_save_v2_source_summary", {
                  count: details.activeSnapshot.fileCount,
                  size: formatBytes(details.activeSnapshot.totalSizeBytes),
                })}
              </span>
            </div>
          </div>
          {comparisonRoots.length > 0 ? (
            <CloudSaveV2FileTreeView
              roots={comparisonRoots}
              mode="comparison"
              onOpenFolder={onOpenFolder}
              onRebindCustomPath={onRebindCustomPath}
              onRemoveCustomPath={onRemoveCustomPath}
              customPathActionsDisabled={actionsDisabled}
            />
          ) : (
            <p className="cloud-save-v2__browser-empty">
              {t("cloud_save_v2_no_visible_differences")}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (localRoots.length > 0) {
    return (
      <div
        className="cloud-save-v2__browser-local-tree"
        onScroll={(event) =>
          setIsFileListScrolled(event.currentTarget.scrollTop > 0)
        }
      >
        <div
          className={`cloud-save-v2__browser-scroll-shadow ${isFileListScrolled ? "cloud-save-v2__browser-scroll-shadow--visible" : ""}`}
        />
        <CloudSaveV2FileTreeView
          roots={localRoots}
          mode="local"
          onOpenFolder={onOpenFolder}
          onRebindCustomPath={onRebindCustomPath}
          onRemoveCustomPath={onRemoveCustomPath}
          customPathActionsDisabled={actionsDisabled}
        />
      </div>
    );
  }

  if (isConflict) {
    return (
      <p className="cloud-save-v2__browser-empty">
        {t("cloud_save_v2_no_local_files")}
      </p>
    );
  }

  return (
    <div className="cloud-save-v2__browser-empty cloud-save-v2__browser-empty--actions">
      <div className="cloud-save-v2__browser-empty-copy">
        <strong>{t("cloud_save_v2_no_local_files")}</strong>
        <span>{t("cloud_save_v2_no_local_files_description")}</span>
      </div>
      <div className="cloud-save-v2__browser-empty-actions">
        <Button disabled={actionsDisabled} onClick={() => void onRetry()}>
          {isLoading ? (
            <CircleNotchIcon className="cloud-save-v2__spinner" size={16} />
          ) : (
            <ArrowClockwiseIcon size={16} />
          )}
          <span>{t("cloud_save_v2_check_again")}</span>
        </Button>
        {addCustomPathButton}
      </div>
    </div>
  );
}
