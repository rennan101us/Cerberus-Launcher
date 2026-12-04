import { ChevronLeftIcon, TrashIcon } from "@primer/octicons-react";
import type { RomFolder } from "@types";
import { useTranslation } from "react-i18next";
import { Button, FocusItem } from "../../../../components";
import { ConfirmationModal } from "../../../../components/modals";
import { EMULATION_DETAIL_BACK_BUTTON_ID, EMULATION_DETAIL_EXECUTABLE_BUTTON_ID, EMULATION_DETAIL_REDETECT_BUTTON_ID, EMULATION_DETAIL_REMOVE_EMULATOR_BUTTON_ID } from "../../settings-navigation";

export interface DetailBackButtonProps {
  onBack: () => void;
}

export function DetailBackButton({ onBack }: Readonly<DetailBackButtonProps>) {
  const { t } = useTranslation("settings");

  return (
    <FocusItem
      id={EMULATION_DETAIL_BACK_BUTTON_ID}
      navigationOverrides={{
        left: { type: "block" },
        right: {
          type: "item",
          itemId: EMULATION_DETAIL_REMOVE_EMULATOR_BUTTON_ID,
        },
        down: {
          type: "item",
          itemId: EMULATION_DETAIL_EXECUTABLE_BUTTON_ID,
        },
      }}
      asChild
    >
      <button
        type="button"
        className="emulator-detail__breadcrumb"
        onClick={onBack}
      >
        <ChevronLeftIcon size={12} />
        <span>{t("back_to_emulation")}</span>
      </button>
    </FocusItem>
  );
}

export interface DetailHeroBPProps {
  title: string;
  icon: string | undefined;
  detectedName: string;
  isConfigured: boolean;
  totalFiles: number;
  removeDisabled: boolean;
  onRemove: () => void;
}

export function DetailHeroBP({
  title,
  icon,
  detectedName,
  isConfigured,
  totalFiles,
  removeDisabled,
  onRemove,
}: Readonly<DetailHeroBPProps>) {
  const { t } = useTranslation("settings");

  return (
    <section className="emulator-detail__hero">
      <div className="emulator-detail__hero-text">
        <h2 className="emulator-detail__hero-title">{title}</h2>
        <div className="emulator-detail__hero-meta">
          {icon ? (
            <img
              src={icon}
              alt=""
              className="emulator-detail__hero-icon"
              aria-hidden="true"
            />
          ) : null}
          <span className="emulator-detail__hero-detected">
            {isConfigured
              ? t("detected", { name: detectedName })
              : t("not_detected")}
          </span>
          <span className="emulator-detail__dot" />
          <span className="emulator-detail__hero-count">
            <span className="emulator-detail__hero-count-dot" />
            {t("games_found_other", { count: totalFiles })}
          </span>
        </div>
      </div>

      <div className="emulator-detail__hero-actions">
        <Button
          focusId={EMULATION_DETAIL_REMOVE_EMULATOR_BUTTON_ID}
          focusNavigationOverrides={{
            left: {
              type: "item",
              itemId: EMULATION_DETAIL_BACK_BUTTON_ID,
            },
            right: { type: "block" },
            down: {
              type: "item",
              itemId: EMULATION_DETAIL_REDETECT_BUTTON_ID,
            },
          }}
          variant="danger"
          disabled={removeDisabled}
          icon={<TrashIcon size={14} />}
          onClick={onRemove}
        >
          {t("remove_emulator")}
        </Button>
      </div>
    </section>
  );
}

export interface RedetectOutcome {
  executablePath: string | null;
  detectedVersion: string | null;
}

export interface RedetectToasts {
  showErrorToast: (title: string, options?: object) => void;
  showSuccessToast: (title: string, options?: object) => void;
  toastOptions: object;
}

export const notifyRedetectOutcomeBP = (
  next: RedetectOutcome,
  previous: RedetectOutcome,
  { showErrorToast, showSuccessToast, toastOptions }: RedetectToasts
): void => {
  if (next.executablePath === null) {
    showErrorToast("Emulator was not found", toastOptions);
  } else if (next.executablePath !== previous.executablePath) {
    showSuccessToast("Executable path updated", toastOptions);
  } else if (
    next.detectedVersion &&
    next.detectedVersion !== previous.detectedVersion
  ) {
    showSuccessToast("Version updated", {
      ...toastOptions,
      message: `v${next.detectedVersion}`,
    });
  } else {
    showSuccessToast("Detection refreshed", toastOptions);
  }
};

export interface DetailModalsBPProps {
  emulatorName: string;
  folderToRemove: RomFolder | null;
  removeEmulatorOpen: boolean;
  onConfirmRemoveFolder: () => void;
  onCloseRemoveFolder: () => void;
  onConfirmRemoveEmulator: () => void;
  onCloseRemoveEmulator: () => void;
}

export function DetailModalsBP({
  emulatorName,
  folderToRemove,
  removeEmulatorOpen,
  onConfirmRemoveFolder,
  onCloseRemoveFolder,
  onConfirmRemoveEmulator,
  onCloseRemoveEmulator,
}: Readonly<DetailModalsBPProps>) {
  const { t } = useTranslation("settings");

  return (
    <>
      <ConfirmationModal
        visible={folderToRemove !== null}
        title={t("remove_rom_folder_title")}
        description={t("remove_rom_folder_description", {
          path: folderToRemove?.path ?? "",
        })}
        confirmLabel={t("remove")}
        danger
        onClose={onCloseRemoveFolder}
        onConfirm={onConfirmRemoveFolder}
      />

      <ConfirmationModal
        visible={removeEmulatorOpen}
        title={t("remove_emulator_title", { name: emulatorName })}
        description={t("remove_emulator_description", { name: emulatorName })}
        confirmLabel={t("remove")}
        danger
        onClose={onCloseRemoveEmulator}
        onConfirm={onConfirmRemoveEmulator}
      />
    </>
  );
}

export interface ExecSectionProps {
  icon: string | null;
  name: string;
  detectedVersion: string | null;
  executablePath: string | null;
  executableExists: boolean;
  isBusy: boolean;
  execDownTargetId: string;
  onBrowse: () => void;
  onRedetect: () => void;
}
