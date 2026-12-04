import { useTranslation } from "react-i18next";
import { Modal } from "@renderer/components";
import { CloudSavePanel } from "./cloud-save-modal-part-2";
import type { CloudSaveModalProps } from "./cloud-save-modal-part-1";

export function CloudSaveModal({
  visible,
  onClose,
  ...panelProps
}: Readonly<CloudSaveModalProps>) {
  const { t } = useTranslation("game_details");

  return (
    <Modal
      className="cloud-save-v2__dialog"
      visible={visible}
      title={t("cloud_save_v2_modal_title")}
      description={t("cloud_save_v2_modal_description")}
      onClose={onClose}
    >
      <div className="cloud-save-v2__dialog-content">
        <CloudSavePanel {...panelProps} active={visible} />
      </div>
    </Modal>
  );
}
