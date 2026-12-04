import { useTranslation } from "react-i18next";
import { Modal } from "../../../../common";
import { BIG_PICTURE_CLOUD_SAVE_TOGGLE_BUTTON_ID } from "./cloud-save-modal-part-1";
import { BigPictureCloudSavePanel } from "./cloud-save-modal-part-2";
import type { BigPictureCloudSaveModalProps } from "./cloud-save-modal-part-1";

export function BigPictureCloudSaveModal({
  visible,
  onClose,
  ...panelProps
}: Readonly<BigPictureCloudSaveModalProps>) {
  const { t } = useTranslation("game_details");

  return (
    <Modal
      visible={visible}
      title={t("cloud_save_v2_modal_title")}
      description={t("cloud_save_v2_modal_description")}
      onClose={onClose}
      closeOnBackdrop={
        !panelProps.isSyncing && !panelProps.isBindingEmulatorDestination
      }
      closeOnEscape={
        !panelProps.isSyncing && !panelProps.isBindingEmulatorDestination
      }
      busy={panelProps.isSyncing || panelProps.isBindingEmulatorDestination}
      initialFocusId={BIG_PICTURE_CLOUD_SAVE_TOGGLE_BUTTON_ID}
      className="big-picture-cloud-save-modal"
    >
      <BigPictureCloudSavePanel {...panelProps} stealFocusOnActionAppear />
    </Modal>
  );
}
