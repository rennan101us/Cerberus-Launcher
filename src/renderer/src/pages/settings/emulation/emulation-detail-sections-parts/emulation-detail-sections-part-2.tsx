import { useTranslation } from "react-i18next";
import cn from "classnames";
import { ChevronLeftIcon, FileDirectoryIcon, SyncIcon } from "@primer/octicons-react";
import { Button } from "@renderer/components";
import { type ClassicsEmulatorTarget } from "@shared";
import type { RomFolder } from "@types";
import { EmulatorResourceRow } from "../emulator-resource-row";
import type { DetailHeaderProps } from "./emulation-detail-sections-part-1";

export function DetailHeader({
  title,
  icon,
  detectedName,
  isConfigured,
  detectedVersion,
  totalFiles,
  rescanDisabled,
  rescanSpinning,
  onBack,
  onRescan,
}: Readonly<DetailHeaderProps>) {
  const { t } = useTranslation("settings");

  return (
    <>
      <button
        type="button"
        className="emulator-detail__breadcrumb"
        onClick={onBack}
      >
        <ChevronLeftIcon size={12} />
        <span>{t("back_to_emulation")}</span>
      </button>

      <section className="emulator-detail__hero">
        <div className="emulator-detail__hero-text">
          <h2 className="emulator-detail__hero-title">{title}</h2>
          <div className="emulator-detail__hero-meta">
            {icon && (
              <img
                src={icon}
                alt=""
                className="emulator-detail__hero-icon"
                aria-hidden="true"
              />
            )}
            <span className="emulator-detail__hero-detected">
              {isConfigured
                ? t("detected", { name: detectedName })
                : t("not_detected")}
            </span>
            {detectedVersion && (
              <span className="emulator-detail__hero-version">
                v{detectedVersion}
              </span>
            )}
            <span className="emulator-detail__dot" />
            <span className="emulator-detail__hero-count">
              <span className="emulator-detail__hero-count-dot" />
              {t("games_found_other", { count: totalFiles })}
            </span>
          </div>
        </div>
        <div className="emulator-detail__hero-actions">
          <Button theme="primary" onClick={onRescan} disabled={rescanDisabled}>
            <SyncIcon
              size={16}
              className={
                rescanSpinning
                  ? "emulator-detail__redetect-icon--spinning"
                  : undefined
              }
            />
            <span>{t("rescan_library")}</span>
          </Button>
        </div>
      </section>
    </>
  );
}

export interface DetailTabBarProps<T extends string> {
  tabs: { id: T; label: string }[];
  activeTab: T;
  onChange: (tab: T) => void;
}

export function DetailTabBar<T extends string>({
  tabs,
  activeTab,
  onChange,
}: Readonly<DetailTabBarProps<T>>) {
  return (
    <div className="emulator-detail__tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          className={cn("emulator-detail__tab", {
            "emulator-detail__tab--active": activeTab === tab.id,
          })}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export interface ExecutableRowProps {
  executablePath: string | null;
  executableExists: boolean;
  busy: boolean;
  onRedetect: () => void;
  onBrowse: () => void;
}

export function ExecutableRow({
  executablePath,
  executableExists,
  busy,
  onRedetect,
  onBrowse,
}: Readonly<ExecutableRowProps>) {
  const { t } = useTranslation("settings");
  const isConfigured = executablePath !== null;

  let statusLabel = t("not_detected");
  if (isConfigured) {
    statusLabel = executableExists ? t("synced") : t("executable_missing");
  }

  return (
    <EmulatorResourceRow
      title={t("executable_path_title")}
      description={t("executable_path_description")}
      detected={isConfigured && executableExists}
      statusLabel={statusLabel}
      path={{
        text: executablePath,
        placeholder: t("select_executable_placeholder"),
        onClick: onBrowse,
        disabled: busy,
        title: t("change_executable_path"),
      }}
      actions={
        <>
          <Button theme="outline" onClick={onRedetect} disabled={busy}>
            <SyncIcon
              size={13}
              className={
                busy ? "emulator-detail__redetect-icon--spinning" : undefined
              }
            />
            <span>{t("re_detect")}</span>
          </Button>
          <Button theme="primary" onClick={onBrowse} disabled={busy}>
            <FileDirectoryIcon size={16} />
            <span>{t("browse")}</span>
          </Button>
        </>
      }
    />
  );
}

export interface RedetectOutcome {
  executablePath: string | null;
  detectedVersion: string | null;
}

export const notifyRedetectOutcome = (
  next: RedetectOutcome,
  previous: RedetectOutcome,
  name: string,
  t: (key: string, options?: Record<string, unknown>) => string,
  showErrorToast: (message: string) => void,
  showSuccessToast: (message: string) => void
): void => {
  if (next.executablePath === null) {
    showErrorToast(t("redetect_not_found", { name }));
  } else if (next.executablePath !== previous.executablePath) {
    showSuccessToast(t("redetect_path_updated"));
  } else if (
    next.detectedVersion &&
    next.detectedVersion !== previous.detectedVersion
  ) {
    showSuccessToast(
      t("redetect_version_updated", { version: next.detectedVersion })
    );
  } else {
    showSuccessToast(t("redetect_unchanged"));
  }
};

export interface DetailRemoveModalsProps {
  emulatorName: string;
  removeTarget: ClassicsEmulatorTarget;
  folderToRemove: RomFolder | null;
  removeEmulatorOpen: boolean;
  busy: boolean;
  onConfirmRemoveFolder: () => void;
  onCloseRemoveFolder: () => void;
  onConfirmRemoveEmulator: (gamesToRemove: number) => void;
  onCloseRemoveEmulator: () => void;
}
