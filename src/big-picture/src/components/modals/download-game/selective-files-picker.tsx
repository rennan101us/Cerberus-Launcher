import { useCallback, useEffect, useState } from "react";
import { Downloader } from "@shared";
import type { TorrentFile } from "@types";
import {
  Button,
  Checkbox,
  HorizontalFocusGroup,
  Modal,
  Typography,
  VerticalFocusGroup,
} from "../../common";

export interface SelectiveFilesPickerModalProps {
  visible: boolean;
  uri: string | null;
  downloader: Downloader | null;
  selectedIndices: number[] | null;
  onConfirm: (indices: number[] | null) => void;
  onClose: () => void;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx > 1 ? 2 : 0)} ${units[idx]}`;
}

const DEBRID_DOWNLOADERS = new Set<Downloader>([
  Downloader.RealDebrid,
  Downloader.TorBox,
  Downloader.Premiumize,
  Downloader.AllDebrid,
]);

export function SelectiveFilesPickerModal({
  visible,
  uri,
  downloader,
  selectedIndices,
  onConfirm,
  onClose,
}: Readonly<SelectiveFilesPickerModalProps>) {
  const [files, setFiles] = useState<TorrentFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedSet, setCheckedSet] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!visible || !uri || downloader == null) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    const request = DEBRID_DOWNLOADERS.has(downloader)
      ? window.electron.getDebridFiles(uri, downloader)
      : window.electron.getTorrentFiles(uri);

    request
      .then((res) => {
        if (cancelled) return;
        if (res && "ok" in res && res.ok && Array.isArray(res.data?.files)) {
          setFiles(res.data.files);
          if (selectedIndices && selectedIndices.length > 0) {
            setCheckedSet(new Set(selectedIndices));
          } else {
            setCheckedSet(new Set(res.data.files.map((f) => f.index)));
          }
        } else {
          setFiles([]);
          setError(
            (res && "error" in res && res.error) ||
              "Não foi possível listar os arquivos deste torrent."
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFiles([]);
          setError("Erro ao consultar a lista de arquivos.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [downloader, selectedIndices, uri, visible]);

  const toggleIndex = useCallback((index: number, checked: boolean) => {
    setCheckedSet((prev) => {
      const next = new Set(prev);
      if (checked) next.add(index);
      else next.delete(index);
      return next;
    });
  }, []);

  const handleSave = useCallback(() => {
    if (files.length === 0 || checkedSet.size === files.length) {
      onConfirm(null);
    } else {
      onConfirm(Array.from(checkedSet).sort((a, b) => a - b));
    }
    onClose();
  }, [checkedSet, files.length, onClose, onConfirm]);

  return (
    <Modal
      visible={visible}
      title="Selecionar Arquivos do Download"
      description="Escolha quais arquivos deseja baixar antes de iniciar."
      onClose={onClose}
    >
      <VerticalFocusGroup
        regionId="bp-selective-files-modal"
        style={{ display: "flex", flexDirection: "column", gap: 12 }}
      >
        {loading ? (
          <Typography color="secondary">Carregando lista de arquivos...</Typography>
        ) : error ? (
          <Typography color="secondary">{error}</Typography>
        ) : files.length === 0 ? (
          <Typography color="secondary">Nenhum arquivo encontrado.</Typography>
        ) : (
          <div
            style={{
              maxHeight: 320,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              paddingRight: 4,
            }}
          >
            {files.map((file) => (
              <Checkbox
                key={file.index}
                id={`bp-selective-file-${file.index}`}
                label={`${file.path} (${formatFileSize(file.length)})`}
                checked={checkedSet.has(file.index)}
                onChange={(checked) => toggleIndex(file.index, checked)}
                block
              />
            ))}
          </div>
        )}

        <HorizontalFocusGroup
          regionId="bp-selective-files-actions"
          style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}
        >
          <Button
            focusId="bp-selective-files-cancel"
            variant="secondary"
            size="small"
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            focusId="bp-selective-files-confirm"
            variant="primary"
            size="small"
            disabled={loading || checkedSet.size === 0}
            onClick={handleSave}
          >
            Confirmar ({checkedSet.size}/{files.length})
          </Button>
        </HorizontalFocusGroup>
      </VerticalFocusGroup>
    </Modal>
  );
}
