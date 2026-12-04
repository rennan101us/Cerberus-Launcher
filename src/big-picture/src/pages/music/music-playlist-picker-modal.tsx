import "./music-migrate-modal.scss";
import { Modal } from "../../components/common/modal";
import { Input } from "../../components/common/input";
import { VerticalFocusGroup } from "../../components/common/vertical-focus-group";
import { MusicButton } from "./music-button";
import { useState } from "react";
import { ListPlusIcon, PlusIcon } from "@phosphor-icons/react";
import type {
  MusicPlaylist,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";

interface MusicPlaylistPickerModalProps {
  open: boolean;
  tracks: MusicTrack[];
  playlists: MusicPlaylist[];
  title?: string;
  onClose: () => void;
  onSelectPlaylist: (playlistId: string, tracks: MusicTrack[]) => Promise<void>;
  onCreatePlaylist: (name: string, tracks: MusicTrack[]) => Promise<void>;
}

export function MusicPlaylistPickerModal({
  open,
  tracks,
  playlists,
  title,
  onClose,
  onSelectPlaylist,
  onCreatePlaylist,
}: MusicPlaylistPickerModalProps) {
  const [creating, setCreating] = useState(playlists.length === 0);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open || tracks.length === 0) return null;

  const showCreateForm = creating || playlists.length === 0;

  const handleCreate = async () => {
    const clean = newName.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await onCreatePlaylist(clean, tracks);
      setNewName("");
      setCreating(false);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handlePick = async (playlistId: string) => {
    setBusy(true);
    try {
      await onSelectPlaylist(playlistId, tracks);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={open}
      onClose={onClose}
      busy={busy}
      title={
        title ||
        (tracks.length > 1
          ? `Adicionar ${tracks.length} músicas à playlist`
          : "Adicionar à playlist")
      }
      description={
        tracks.length === 1
          ? `${tracks[0].title} • ${tracks[0].artist}`
          : `${tracks.length} faixas selecionadas`
      }
      className="bp-music-migration-dialog"
    >
      <VerticalFocusGroup
        regionId="music-playlist-picker"
        className="bp-music-migration-content"
      >
        {showCreateForm ? (
          <div className="bp-music-modal__create-box">
            <p className="bp-music-modal__hint">
              {playlists.length === 0
                ? "Você ainda não tem nenhuma playlist. Crie uma agora:"
                : "Nome da nova playlist:"}
            </p>
            <div className="bp-music-modal__row">
              <Input
                autoOpenKeyboard
                type="text"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCreate();
                }}
                placeholder="Ex: Favoritas, Treino, Gaming..."
              />
              <MusicButton
                type="button"
                className="is-primary"
                disabled={busy || !newName.trim()}
                onClick={() => void handleCreate()}
              >
                Criar e adicionar
              </MusicButton>
            </div>
            {playlists.length > 0 && (
              <MusicButton
                type="button"
                className="bp-music-modal__link-btn"
                onClick={() => setCreating(false)}
              >
                Voltar para playlists existentes
              </MusicButton>
            )}
          </div>
        ) : (
          <div className="bp-music-modal__picker-list">
            <MusicButton
              type="button"
              className="bp-music-modal__picker-item is-new"
              onClick={() => setCreating(true)}
            >
              <PlusIcon size={18} />
              <span>Criar nova playlist</span>
            </MusicButton>
            {playlists.map((pl) => (
              <MusicButton
                key={pl.id}
                type="button"
                className="bp-music-modal__picker-item"
                disabled={busy}
                onClick={() => void handlePick(pl.id)}
              >
                <ListPlusIcon size={18} />
                <div className="bp-music-modal__picker-meta">
                  <strong>{pl.title}</strong>
                  <span>{pl.tracks?.length ?? pl.trackCount ?? 0} músicas</span>
                </div>
              </MusicButton>
            ))}
          </div>
        )}
      </VerticalFocusGroup>
    </Modal>
  );
}
