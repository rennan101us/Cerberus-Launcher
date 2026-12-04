import { AlertIcon, CheckCircleFillIcon, PackageIcon, PencilIcon, SyncIcon } from "@primer/octicons-react";
import type { RomFolder } from "@types";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, FocusItem, HorizontalFocusGroup } from "../../../../components";
import { EMULATION_DETAIL_BACK_BUTTON_ID, EMULATION_DETAIL_EXECUTABLE_REGION_ID, EMULATION_DETAIL_EXECUTABLE_BUTTON_ID, EMULATION_DETAIL_REDETECT_BUTTON_ID, EMULATION_DETAIL_REMOVE_EMULATOR_BUTTON_ID } from "../../settings-navigation";
import type { ExecSectionProps } from "./detail-sections-part-1";

export function ExecSection({
  icon,
  name,
  detectedVersion,
  executablePath,
  executableExists,
  isBusy,
  execDownTargetId,
  onBrowse,
  onRedetect,
}: Readonly<ExecSectionProps>) {
  const { t } = useTranslation("settings");
  const isConfigured = executablePath !== null;

  let statusBadge: ReactNode = null;
  if (isConfigured) {
    statusBadge = executableExists ? (
      <span className="emulator-detail__synced">
        <CheckCircleFillIcon size={14} />
        <span>{t("synced")}</span>
      </span>
    ) : (
      <span className="emulator-detail__path-missing">
        <AlertIcon size={14} />
        <span>{t("executable_missing")}</span>
      </span>
    );
  }

  return (
    <section className="emulator-detail__section">
      <header className="emulator-detail__section-header">
        <div className="emulator-detail__section-text">
          <div className="emulator-detail__section-title-row">
            <h3>{t("emulator_section_title")}</h3>
            {statusBadge}
          </div>
          <p>{t("emulator_section_description")}</p>
        </div>
      </header>

      <HorizontalFocusGroup
        regionId={EMULATION_DETAIL_EXECUTABLE_REGION_ID}
        className="emulator-detail__row emulator-detail__exec-row"
      >
        {icon ? (
          <img
            src={icon}
            alt=""
            className="emulator-detail__exec-icon"
            aria-hidden="true"
          />
        ) : (
          <PackageIcon size={24} />
        )}

        <div className="emulator-detail__exec-info">
          <div className="emulator-detail__exec-header">
            <span className="emulator-detail__exec-name">{name}</span>
            {detectedVersion ? (
              <>
                <span className="emulator-detail__dot" />
                <span className="emulator-detail__exec-version">
                  v{detectedVersion}
                </span>
              </>
            ) : null}
          </div>

          <span className="emulator-detail__exec-label">
            {t("executable_path")}
          </span>

          <FocusItem
            id={EMULATION_DETAIL_EXECUTABLE_BUTTON_ID}
            navigationOverrides={{
              left: { type: "block" },
              right: {
                type: "item",
                itemId: EMULATION_DETAIL_REDETECT_BUTTON_ID,
              },
              up: {
                type: "item",
                itemId: EMULATION_DETAIL_BACK_BUTTON_ID,
              },
              down: {
                type: "item",
                itemId: execDownTargetId,
              },
            }}
            asChild
          >
            <button
              type="button"
              className="emulator-detail__exec-path-button"
              onClick={onBrowse}
              disabled={isBusy}
              title={t("change_executable_path")}
              aria-label={t("change_executable_path")}
            >
              <span
                className={`emulator-detail__exec-path-text${
                  executablePath
                    ? ""
                    : " emulator-detail__exec-path-text--placeholder"
                }`}
                title={executablePath ?? undefined}
              >
                {executablePath ?? t("select_executable_placeholder")}
              </span>
              <PencilIcon
                size={12}
                className="emulator-detail__exec-path-pencil"
              />
            </button>
          </FocusItem>
        </div>

        <div className="emulator-detail__exec-actions">
          <Button
            focusId={EMULATION_DETAIL_REDETECT_BUTTON_ID}
            focusNavigationOverrides={{
              left: {
                type: "item",
                itemId: EMULATION_DETAIL_EXECUTABLE_BUTTON_ID,
              },
              right: { type: "block" },
              up: {
                type: "item",
                itemId: EMULATION_DETAIL_REMOVE_EMULATOR_BUTTON_ID,
              },
              down: {
                type: "item",
                itemId: execDownTargetId,
              },
            }}
            variant="secondary"
            disabled={isBusy}
            icon={<SyncIcon size={13} />}
            onClick={onRedetect}
          >
            {t("re_detect")}
          </Button>
        </div>
      </HorizontalFocusGroup>
    </section>
  );
}

export interface RomFoldersSectionBPProps {
  folders: RomFolder[];
  isBusy: boolean;
  addUpTargetId: string;
  rowsDownTargetId: string;
  onAddFolder: () => void;
  onToggleSubfolders: (folder: RomFolder) => void;
  onRemoveRequest: (folder: RomFolder) => void;
}
