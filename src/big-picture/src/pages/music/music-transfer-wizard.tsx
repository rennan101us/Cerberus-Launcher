import { useState, type ReactNode } from "react";
import type {
  MusicMigrationProgress,
  TransferLibrarySummary,
  TransferPlatform,
  TransferSelection,
} from "../../../../types/ipc/music.ipc.types";
import { Button } from "../../components/common/button";

const PLATFORMS: Array<{ id: TransferPlatform; label: string }> = [
  { id: "spotify", label: "Spotify" },
  { id: "apple", label: "Apple Music" },
  { id: "soundcloud", label: "SoundCloud" },
  { id: "ytmusic", label: "YouTube Music" },
];

type WizardStage =
  | "idle"
  | "checking"
  | "authorizing"
  | "loading-summary"
  | "transferring";

function platformLabel(id: TransferPlatform): string {
  return PLATFORMS.find((p) => p.id === id)?.label ?? id.toUpperCase();
}

interface MusicTransferWizardProps {
  progress: MusicMigrationProgress | null;
  progressContent: ReactNode;
  onError: (message: string | null) => void;
}

export function MusicTransferWizard({ onError, progress, progressContent }: MusicTransferWizardProps) {
  const [platform, setPlatform] = useState<TransferPlatform | null>(null);
  const [accountName, setAccountName] = useState<string | null>(null);
  const [summary, setSummary] = useState<TransferLibrarySummary | null>(null);
  const [stage, setStage] = useState<WizardStage>("idle");
  const [selection, setSelection] = useState<TransferSelection>({
    includeLikedTracks: true,
    includeAlbums: true,
    includeArtists: true,
    playlistIds: [],
  });

  const busy = stage !== "idle";

  const applySummary = (sum: TransferLibrarySummary) => {
    setSummary(sum);
    setSelection({
      includeLikedTracks: sum.likedTracksCount > 0,
      includeAlbums: sum.albumsCount > 0,
      includeArtists: sum.artistsCount > 0,
      playlistIds: sum.playlists.map((p) => p.id),
    });
  };

  const handleSelectPlatform = async (next: TransferPlatform) => {
    setPlatform(next);
    setSummary(null);
    setAccountName(null);
    onError(null);
    setStage("checking");
    try {
      const status = await window.electron.musicTransferStatus(next);
      if (status.connected) {
        setAccountName(status.accountName || platformLabel(next));
        setStage("loading-summary");
        const sum = await window.electron.musicTransferSummary(next);
        applySummary(sum);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao verificar conta.");
    } finally {
      setStage("idle");
    }
  };

  const handleConnect = async () => {
    if (!platform) return;
    onError(null);
    setStage("authorizing");
    try {
      const status = await window.electron.musicTransferConnect(platform);
      if (!status.connected) {
        onError("Login cancelado ou não concluído. Tente novamente.");
        return;
      }
      setAccountName(status.accountName || platformLabel(platform));
      setStage("loading-summary");
      const sum = await window.electron.musicTransferSummary(platform);
      applySummary(sum);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao conectar conta.");
    } finally {
      setStage("idle");
    }
  };

  const handleStartTransfer = async () => {
    if (!platform) return;
    onError(null);
    setStage("transferring");
    try {
      await window.electron.musicTransferStart(platform, selection);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao iniciar transferência.");
    } finally {
      setStage("idle");
    }
  };

  const togglePlaylist = (id: string) => {
    setSelection((prev) => {
      const exists = prev.playlistIds.includes(id);
      return {
        ...prev,
        playlistIds: exists
          ? prev.playlistIds.filter((pid) => pid !== id)
          : [...prev.playlistIds, id],
      };
    });
  };

  const stageMessage =
    stage === "checking"
      ? `Verificando sessão conectada em ${platform ? platformLabel(platform) : ""}...`
      : stage === "authorizing"
        ? `Aguardando login na janela do ${platform ? platformLabel(platform) : "serviço"}... Assim que autenticar, a janela fechará automaticamente.`
        : stage === "loading-summary"
          ? "Conta conectada! Puxando seus artistas, álbuns, músicas favoritadas e playlists..."
          : stage === "transferring"
            ? "Sincronizando artistas, álbuns, músicas e playlists para o Cerberus Music..."
            : null;

  return (
    <div className="bp-music-transfer-wizard">
      <div className="bp-music-modal__row" style={{ flexWrap: "wrap", gap: 8 }}>
        {PLATFORMS.map((p) => (
          <Button
            key={p.id}
            focusId={`music-transfer-platform-${p.id}`}
            size="small"
            variant={platform === p.id ? "primary" : "secondary"}
            disabled={busy}
            onClick={() => void handleSelectPlatform(p.id)}
          >
            {p.label}
          </Button>
        ))}
      </div>

      {stageMessage && (
        <p
          className="bp-music-modal__hint"
          role="status"
          aria-live="polite"
          style={{ marginTop: 10, marginBottom: 4 }}
        >
          {stageMessage}
        </p>
      )}

      {platform && !summary && (
        <div className="bp-music-modal__row" style={{ marginTop: 10 }}>
          <Button
            focusId="music-transfer-connect-btn"
            className="is-primary"
            disabled={busy}
            onClick={() => void handleConnect()}
          >
            {stage === "authorizing"
              ? "Aguardando login..."
              : stage === "loading-summary"
                ? "Carregando biblioteca..."
                : `Conectar conta ${platformLabel(platform)}`}
          </Button>
        </div>
      )}

      {platform && summary && (
        <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
          <p className="bp-music-modal__hint" style={{ margin: 0 }}>
            Conectado como <strong>{accountName}</strong>. Selecione o que migrar para sua biblioteca:
          </p>

          <div className="bp-music-modal__row" style={{ flexWrap: "wrap", gap: 8 }}>
            <Button
              focusId="music-transfer-opt-tracks"
              size="small"
              variant={selection.includeLikedTracks ? "primary" : "secondary"}
              onClick={() =>
                setSelection((s) => ({ ...s, includeLikedTracks: !s.includeLikedTracks }))
              }
            >
              {selection.includeLikedTracks ? "✓ " : ""}Músicas ({summary.likedTracksCount})
            </Button>
            <Button
              focusId="music-transfer-opt-artists"
              size="small"
              variant={selection.includeArtists ? "primary" : "secondary"}
              onClick={() =>
                setSelection((s) => ({ ...s, includeArtists: !s.includeArtists }))
              }
            >
              {selection.includeArtists ? "✓ " : ""}Artistas ({summary.artistsCount})
            </Button>
            <Button
              focusId="music-transfer-opt-albums"
              size="small"
              variant={selection.includeAlbums ? "primary" : "secondary"}
              onClick={() =>
                setSelection((s) => ({ ...s, includeAlbums: !s.includeAlbums }))
              }
            >
              {selection.includeAlbums ? "✓ " : ""}Álbuns ({summary.albumsCount})
            </Button>
          </div>

          {summary.playlists.length > 0 && (
            <div style={{ maxHeight: 140, overflowY: "auto", display: "flex", flexWrap: "wrap", gap: 6 }}>
              {summary.playlists.slice(0, 24).map((pl) => {
                const selected = selection.playlistIds.includes(pl.id);
                return (
                  <Button
                    key={pl.id}
                    focusId={`music-transfer-pl-${pl.id}`}
                    size="small"
                    variant={selected ? "primary" : "secondary"}
                    onClick={() => togglePlaylist(pl.id)}
                  >
                    {selected ? "✓ " : ""}
                    {pl.title}
                    {pl.trackCount > 0 ? ` (${pl.trackCount})` : ""}
                  </Button>
                );
              })}
            </div>
          )}

          {progress && progress.localPlaylistId.startsWith(`transfer-${platform}-`) && progressContent}
          <div className="bp-music-modal__row" style={{ gap: 8 }}>
            <Button
              focusId="music-transfer-start-btn"
              className="is-primary"
              disabled={busy}
              onClick={() => void handleStartTransfer()}
            >
              {stage === "transferring"
                ? "Transferindo..."
                : "Transferir para o Cerberus Music"}
            </Button>
            <Button
              focusId="music-transfer-disconnect-btn"
              size="small"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                await window.electron.musicTransferDisconnect(platform);
                setSummary(null);
                setAccountName(null);
              }}
            >
              Desconectar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
