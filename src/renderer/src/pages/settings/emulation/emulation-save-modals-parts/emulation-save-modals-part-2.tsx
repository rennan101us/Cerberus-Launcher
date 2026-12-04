import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Modal, TextField } from "@renderer/components";
import type { EmulationCloudSave } from "@types";
import "../emulation-save-modals.scss";

export interface RenameModalProps {
  save: EmulationCloudSave | null;
  onClose: () => void;
  onRenamed: () => void;
}

export function RenameModal({
  save,
  onClose,
  onRenamed,
}: Readonly<RenameModalProps>) {
  const { t } = useTranslation("settings");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(save?.label ?? save?.fileName ?? "");
  }, [save]);

  const handleSave = useCallback(async () => {
    if (!save) return;
    setBusy(true);
    try {
      await window.electron.updateEmulationSaveLabel(save.id, value.trim());
      onRenamed();
      onClose();
    } finally {
      setBusy(false);
    }
  }, [save, value, onRenamed, onClose]);

  return (
    <Modal
      visible={save !== null}
      title={t("cloud_rename_title")}
      description={t("cloud_rename_description")}
      onClose={onClose}
    >
      <div className="emu-save-modal__rename">
        <TextField
          value={value}
          onChange={(e) => setValue(e.target.value)}
          label={t("cloud_rename_label")}
        />
        <Button
          theme="primary"
          onClick={handleSave}
          disabled={busy || value.trim().length === 0}
        >
          {t("cloud_rename_confirm")}
        </Button>
      </div>
    </Modal>
  );
}
