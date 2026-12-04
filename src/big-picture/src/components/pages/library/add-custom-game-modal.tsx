import { useCallback, useState } from "react";
import { FolderOpenIcon, PlusIcon } from "@phosphor-icons/react";
import {
  Button,
  FileExplorerModal,
  HorizontalFocusGroup,
  Input,
  Modal,
  Typography,
  VerticalFocusGroup,
} from "../../common";
import { useBigPictureToast } from "../../../hooks";

export interface AddCustomGameModalProps {
  visible: boolean;
  onClose: () => void;
  onAdded: () => Promise<void> | void;
}

export function AddCustomGameModal({
  visible,
  onClose,
  onAdded,
}: Readonly<AddCustomGameModalProps>) {
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const [title, setTitle] = useState("");
  const [executablePath, setExecutablePath] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const resetAndClose = useCallback(() => {
    setTitle("");
    setExecutablePath("");
    setPickerOpen(false);
    onClose();
  }, [onClose]);

  const handleSubmit = useCallback(async () => {
    const cleanTitle = title.trim();
    const cleanPath = executablePath.trim();
    if (!cleanTitle || !cleanPath || submitting) return;

    setSubmitting(true);
    try {
      await window.electron.addCustomGameToLibrary(cleanTitle, cleanPath);
      await onAdded();
      showSuccessToast(`"${cleanTitle}" adicionado à biblioteca`);
      resetAndClose();
    } catch {
      showErrorToast("Não foi possível adicionar o jogo customizado.");
    } finally {
      setSubmitting(false);
    }
  }, [
    executablePath,
    onAdded,
    resetAndClose,
    showErrorToast,
    showSuccessToast,
    submitting,
    title,
  ]);

  return (
    <>
      <Modal
        visible={visible && !pickerOpen}
        title="Adicionar Jogo Customizado"
        description="Adicione um jogo local manualmente à sua biblioteca."
        initialFocusId="bp-custom-game-title-input"
        onClose={resetAndClose}
      >
        <VerticalFocusGroup
          regionId="bp-custom-game-modal-region"
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          <Input
            focusId="bp-custom-game-title-input"
            placeholder="Nome do jogo"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <Typography color="secondary">
              {executablePath || "Nenhum executável selecionado"}
            </Typography>
            <Button
              focusId="bp-custom-game-pick-exec"
              variant="secondary"
              size="small"
              icon={<FolderOpenIcon size={16} />}
              onClick={() => setPickerOpen(true)}
            >
              Selecionar Executável
            </Button>
          </div>

          <HorizontalFocusGroup
            regionId="bp-custom-game-modal-actions"
            style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}
          >
            <Button
              focusId="bp-custom-game-cancel"
              variant="secondary"
              size="small"
              onClick={resetAndClose}
            >
              Cancelar
            </Button>
            <Button
              focusId="bp-custom-game-confirm"
              variant="primary"
              size="small"
              icon={<PlusIcon size={16} />}
              loading={submitting}
              disabled={!title.trim() || !executablePath.trim()}
              onClick={() => void handleSubmit()}
            >
              Adicionar
            </Button>
          </HorizontalFocusGroup>
        </VerticalFocusGroup>
      </Modal>

      <FileExplorerModal
        visible={pickerOpen}
        title="Selecionar Executável do Jogo"
        onClose={() => setPickerOpen(false)}
        onSelect={(selectedPath) => {
          setExecutablePath(selectedPath);
          if (!title.trim()) {
            const base = selectedPath.split(/[/\\]/).pop() ?? "";
            setTitle(base.replace(/\.[^.]+$/, ""));
          }
          setPickerOpen(false);
        }}
      />
    </>
  );
}
