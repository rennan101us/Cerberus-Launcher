import { useRef, useState, type ChangeEvent } from "react";
import { UploadSimpleIcon } from "@phosphor-icons/react";
import type { MusicMigrationProgress } from "../../../../types/ipc/music.ipc.types";
import { Modal } from "../../components/common/modal";
import { Input } from "../../components/common/input";
import { FocusItem } from "../../components/common/focus-item";
import { VerticalFocusGroup } from "../../components/common/vertical-focus-group";
import "./music-migrate-modal.scss";
import { Button } from "../../components/common/button";
import { MusicTransferWizard } from "./music-transfer-wizard";

interface MusicMigrateModalProps {
  open: boolean;
  progress: MusicMigrationProgress | null;
  onClose: () => void;
  onMigrateUrl: (url: string) => Promise<void>;
  onMigrateFile: (fileName: string, content: string) => Promise<void>;
}

export function MusicMigrateModal({
  open,
  progress,
  onClose,
  onMigrateUrl,
  onMigrateFile,
}: MusicMigrateModalProps) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleSubmitUrl = async () => {
    if (!url.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      await onMigrateUrl(url.trim());
      setUrl("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao iniciar migração."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSubmitting(true);
    try {
      const content = await file.text();
      await onMigrateFile(file.name, content);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao importar arquivo."
      );
    } finally {
      setSubmitting(false);
      e.target.value = "";
    }
  };

  const resolved = progress?.resolved ?? 0;
  const total = progress?.total ?? 0;
  const matched = progress?.matchedCount ?? 0;
  const pct = total > 0 ? Math.round((resolved / total) * 100) : 0;

  const accountProgress = progress?.localPlaylistId.startsWith("transfer-");
  const progressBlock = (
    <div className="bp-music-modal__progress">
          <div className="bp-music-modal__progress-meta">
            <strong>
              {progress?.playlistTitle || "Progresso da migração"}
            </strong>
            <span>
              {resolved}/{total} consultadas ({pct}%)
            </span>
          </div>
          {progress && (
            <div role="status" aria-live="polite">
              <p>
                Lidas na origem: {total} /{" "}
                {progress.sourceTotal ?? "total não confirmado"}
              </p>
              <p>
                Correspondências: {matched} · Importadas:{" "}
                {progress.importedCount ?? 0} · Pendências:{" "}
                {progress.unmatched.length}
              </p>
              <p>
                {progress.status === "running"
                  ? "Migração em andamento"
                  : progress.status === "completed"
                    ? "Importação integral concluída"
                    : progress.status === "partial"
                      ? "Importação parcial — existem pendências ou a leitura da origem não foi confirmada"
                      : "Migração interrompida"}
              </p>
              {progress.sourceWarning && <p>{progress.sourceWarning}</p>}
              {progress.error && <p role="alert">{progress.error}</p>}
            </div>
          )}
          <div className="bp-music-modal__bar">
            <div style={{ width: `${pct}%` }} />
          </div>
          {progress && progress.unmatched.length > 0 && (
            <section
              className="bp-music-modal__unmatched"
              aria-label="Faixas pendentes"
            >
              <h4>{progress.unmatched.length} faixa(s) não encontrada(s)</h4>
              <ul>
                {progress.unmatched.map((u, i) => (
                  <FocusItem
                    key={`${u.title}-${i}`}
                    id={`music-migration-pending-${i}`}
                    asChild
                  >
                    <li tabIndex={0}>
                      {u.artist ? `${u.artist} — ` : ""}
                      {u.title}
                      <p>
                        {u.position ? `Posição ${u.position}: ` : ""}
                        {u.reason || "Correspondência não encontrada."}
                      </p>
                    </li>
                  </FocusItem>
                ))}
              </ul>
            </section>
          )}
        </div>
  );

  return (
    <Modal
      visible={open}
      onClose={onClose}
      title="Migrar do Spotify, Apple Music ou SoundCloud"
      className="bp-music-migration-dialog"
      initialFocusId="music-migrate-url"
    >
      <VerticalFocusGroup
        regionId="music-migration-content"
        className="bp-music-migration-content"
      >
        <p className="bp-music-modal__hint">
          Conecte sua conta (<strong>Spotify, Apple Music, SoundCloud ou YouTube Music</strong>)
          para selecionar músicas, artistas, álbuns e playlists, ou cole um link / arquivo abaixo.
        </p>

        <MusicTransferWizard onError={setError} progress={accountProgress ? progress : null} progressContent={progressBlock} />

        <div className="bp-music-modal__row">
          <Input
            focusId="music-migrate-url"
            autoOpenKeyboard
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSubmitUrl();
            }}
            placeholder="https://open.spotify.com/user/... ou link Apple Music / SoundCloud"
          />
          <Button
            focusId="music-migrate-submit"
            className="is-primary"
            disabled={submitting || !url.trim()}
            onClick={() => void handleSubmitUrl()}
          >
            {submitting ? "Importando..." : "Migrar"}
          </Button>
        </div>

        <div className="bp-music-modal__import-row">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.m3u,.m3u8"
            onChange={(e) => void handleFileChange(e)}
            hidden
          />
          <Button
            variant="secondary"
            size="small"
            focusId="music-migrate-import-file"
            disabled={submitting}
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadSimpleIcon size={16} />
            Importar arquivo (.CSV / .M3U)
          </Button>
        </div>

        {error && <p className="bp-music-modal__error">{error}</p>}

        {progress && !accountProgress && progressBlock}
      </VerticalFocusGroup>
    </Modal>
  );
}
