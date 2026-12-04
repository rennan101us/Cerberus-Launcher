import { useState } from "react";
import {
  Button,
  HorizontalFocusGroup,
  Input,
  Modal,
  VerticalFocusGroup,
} from "../../components";

export function ControllerProfileNameModal({
  initialName,
  onSave,
  onClose,
}: Readonly<{
  initialName: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}>) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await onSave(name.trim());
      onClose();
    } catch {
      setError("Não foi possível salvar o nome. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      visible
      title={initialName ? "Renomear perfil" : "Novo perfil de controle"}
      onClose={onClose}
      busy={busy}
      initialFocusId="controller-profile-name"
    >
      <VerticalFocusGroup>
        <Input
          label="Nome do perfil"
          focusId="controller-profile-name"
          value={name}
          disabled={busy}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        <HorizontalFocusGroup>
          <Button disabled={busy || !name.trim()} onClick={() => void save()}>
            Salvar
          </Button>
          <Button disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
        </HorizontalFocusGroup>
      </VerticalFocusGroup>
    </Modal>
  );
}
