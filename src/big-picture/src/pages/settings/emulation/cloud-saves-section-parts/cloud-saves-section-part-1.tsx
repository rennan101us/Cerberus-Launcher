import type { EmulationCloudSave, EmulationSavePlatform, EmulatorConfig } from "@types";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, HorizontalFocusGroup, Input, Modal, VerticalFocusGroup } from "../../../../components";
import { useBigPictureToast, useNavigation } from "../../../../hooks";
import { SETTINGS_TOAST_OPTIONS } from "../shared";
import { EmulationCloudRestoreModal } from "../emulation-cloud-restore-modal";

export interface CloudSavesSectionProps {
  config: EmulatorConfig;
  refreshKey: number;
  upTargetId: string;
}

export const getDolphinSavePlatformLabel = (
  platform: EmulationSavePlatform
): string | null => {
  if (platform === "gamecube") return "GameCube";
  if (platform === "wii") return "Wii";
  return null;
};

export interface RestoreModalProps {
  save: EmulationCloudSave | null;
  platform: EmulationSavePlatform;
  onClose: () => void;
  onRestored: () => void;
}

export interface RenameModalProps {
  save: EmulationCloudSave | null;
  onClose: () => void;
  onRenamed: () => void;
}

export const RESTORE_MODAL_REGION_ID = "emulation-cloud-restore-modal-region";

export const RESTORE_MODAL_ACTIONS_REGION_ID = "emulation-cloud-restore-modal-actions";

export const RESTORE_MODAL_PICK_BUTTON_ID = "emulation-cloud-restore-pick-button";

export const RESTORE_MODAL_CONFIRM_BUTTON_ID = "emulation-cloud-restore-confirm";

export const RENAME_MODAL_REGION_ID = "emulation-cloud-rename-modal-region";

export const RENAME_MODAL_ACTIONS_REGION_ID = "emulation-cloud-rename-modal-actions";

export const RENAME_MODAL_INPUT_ID = "emulation-cloud-rename-input";

export const RENAME_MODAL_CONFIRM_BUTTON_ID = "emulation-cloud-rename-confirm";

export const formatDate = (iso: string | null): string => {
  if (!iso) return "—";

  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

export function RestoreModal({
  save,
  platform,
  onClose,
  onRestored,
}: Readonly<RestoreModalProps>) {
  const { t } = useTranslation("settings");
  const { showErrorToast, showSuccessToast } = useBigPictureToast();
  const unformattedKey =
    platform === "ps2"
      ? "cloud_restore_unformatted_ps2"
      : "cloud_restore_unformatted";
  return (
    <EmulationCloudRestoreModal
      save={save}
      platform={platform}
      onClose={onClose}
      onRestored={onRestored}
      onRestoreSuccess={(result) =>
        showSuccessToast(
          t(
            result.reason === "manual-import-required"
              ? "cloud_restore_wii_downloaded"
              : "cloud_restore_success"
          ),
          SETTINGS_TOAST_OPTIONS
        )
      }
      onRestoreError={(reason) =>
        showErrorToast(
          t(reason === "unformatted" ? unformattedKey : "cloud_restore_failed"),
          SETTINGS_TOAST_OPTIONS
        )
      }
      regionId={RESTORE_MODAL_REGION_ID}
      actionsRegionId={RESTORE_MODAL_ACTIONS_REGION_ID}
      pickButtonId={RESTORE_MODAL_PICK_BUTTON_ID}
      confirmButtonId={RESTORE_MODAL_CONFIRM_BUTTON_ID}
      modalClassName="emulation-settings__modal"
    />
  );
}

export function RenameModal({ save, onClose, onRenamed }: Readonly<RenameModalProps>) {
  const { t } = useTranslation("settings");
  const { setFocus } = useNavigation();
  const { showErrorToast, showSuccessToast } = useBigPictureToast();
  const [value, setValue] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    setValue(save?.label ?? save?.fileName ?? "");
  }, [save]);

  useEffect(() => {
    if (!save) return;

    const frameId = globalThis.window.requestAnimationFrame(() => {
      setFocus(RENAME_MODAL_INPUT_ID);
    });

    return () => {
      globalThis.window.cancelAnimationFrame(frameId);
    };
  }, [save, setFocus]);

  const handleRename = useCallback(async () => {
    if (!save || value.trim().length === 0) return;

    setIsBusy(true);

    try {
      await globalThis.window.electron.updateEmulationSaveLabel(
        save.id,
        value.trim()
      );
      showSuccessToast("Cloud save renamed", SETTINGS_TOAST_OPTIONS);
      onRenamed();
      onClose();
    } catch {
      showErrorToast("Failed to rename cloud save", SETTINGS_TOAST_OPTIONS);
    } finally {
      setIsBusy(false);
    }
  }, [onClose, onRenamed, save, showErrorToast, showSuccessToast, value]);

  return (
    <Modal
      visible={save !== null}
      title={t("cloud_rename_title")}
      description={t("cloud_rename_description")}
      onClose={onClose}
      className="emulation-settings__modal"
    >
      <VerticalFocusGroup
        regionId={RENAME_MODAL_REGION_ID}
        className="emu-save-modal__rename"
      >
        <Input
          focusId={RENAME_MODAL_INPUT_ID}
          label={t("cloud_rename_label")}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />

        <HorizontalFocusGroup
          regionId={RENAME_MODAL_ACTIONS_REGION_ID}
          className="emu-save-modal__actions"
        >
          <Button variant="secondary" disabled={isBusy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            focusId={RENAME_MODAL_CONFIRM_BUTTON_ID}
            loading={isBusy}
            disabled={value.trim().length === 0}
            onClick={() => {
              void handleRename();
            }}
          >
            {t("cloud_rename_confirm")}
          </Button>
        </HorizontalFocusGroup>
      </VerticalFocusGroup>
    </Modal>
  );
}
