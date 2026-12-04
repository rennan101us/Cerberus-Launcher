import { SyncIcon } from "@primer/octicons-react";
import { useTranslation } from "react-i18next";
import { LibraryStatsGrid } from "@renderer/pages/settings/emulation/emulation-detail-sections";
import { Button, VerticalFocusGroup } from "../../../../components";
import { EMULATION_DETAIL_LIBRARY_REGION_ID, EMULATION_DETAIL_RESCAN_BUTTON_ID } from "../../settings-navigation";
import type { LibraryStatsSectionBPProps } from "./detail-sections-part-3";

export function LibraryStatsSectionBP({
  systemLabel,
  totalFiles,
  storageLabel,
  lastScanLabel,
  romFoldersCount,
  rescanUpTargetId,
  isBusy,
  onRescan,
  children,
}: Readonly<LibraryStatsSectionBPProps>) {
  const { t } = useTranslation("settings");

  return (
    <VerticalFocusGroup
      regionId={EMULATION_DETAIL_LIBRARY_REGION_ID}
      className="emulator-detail__section"
      asChild
    >
      <section>
        <header className="emulator-detail__section-header">
          <div className="emulator-detail__section-text">
            <h3>{t("library_section_title")}</h3>
            <p>{t("library_section_description", { system: systemLabel })}</p>
          </div>
          <div className="emulator-detail__section-actions">
            <Button
              focusId={EMULATION_DETAIL_RESCAN_BUTTON_ID}
              focusNavigationOverrides={{
                left: { type: "block" },
                right: { type: "block" },
                up: {
                  type: "item",
                  itemId: rescanUpTargetId,
                },
              }}
              variant="secondary"
              disabled={isBusy}
              icon={<SyncIcon size={13} />}
              onClick={onRescan}
            >
              {t("rescan")}
            </Button>
          </div>
        </header>

        <LibraryStatsGrid
          systemLabel={systemLabel}
          totalFiles={totalFiles}
          storageLabel={storageLabel}
          lastScanLabel={lastScanLabel}
          romFoldersCount={romFoldersCount}
        />

        {children}
      </section>
    </VerticalFocusGroup>
  );
}
