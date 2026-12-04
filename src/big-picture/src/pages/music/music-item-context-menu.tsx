import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import type {
  MusicAlbum,
  MusicArtist,
  MusicPlaylist,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";
import {
  ContextMenu,
  type ContextMenuItem,
} from "../../components/common/context-menu";
import { Modal } from "../../components/common/modal";
import { Button } from "../../components/common/button";
import { useBigPictureToast } from "../../hooks/use-big-picture-toast.hook";
import type { FocusItemActions } from "../../types/focus-item-actions.types";

export type MusicTrackMenuSource =
  | "continue"
  | "library"
  | "playlist"
  | "home"
  | "search"
  | "detail";

export type MusicContextMenuTarget =
  | {
      kind: "track";
      track: MusicTrack;
      source: MusicTrackMenuSource;
      playlistId?: string;
    }
  | { kind: "artist"; artist: MusicArtist }
  | { kind: "album"; album: MusicAlbum }
  | { kind: "playlist"; playlist: MusicPlaylist };

export interface MusicItemMenuHandlers {
  savedArtists: MusicArtist[];
  savedAlbums: MusicAlbum[];
  savedTracks: MusicTrack[];
  onAddToPlaylist: (track: MusicTrack) => void;
  onSaveArtist: (artist: MusicArtist) => Promise<void>;
  onRemoveArtist: (artistId: string) => Promise<void>;
  onSaveAlbum: (album: MusicAlbum) => Promise<void>;
  onRemoveAlbum: (albumId: string) => Promise<void>;
  onRemoveTrack: (trackId: string) => Promise<void>;
  onRemoveRecentlyPlayed: (trackId: string) => Promise<void>;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
}

interface MusicItemMenuContextValue {
  openMenu: (
    target: MusicContextMenuTarget,
    options?: {
      anchorEl?: HTMLElement | null;
      restoreFocusId?: string | null;
      position?: { x: number; y: number };
    }
  ) => void;
}

const MusicItemMenuContext = createContext<MusicItemMenuContextValue | null>(
  null
);

const norm = (value?: string | null) => (value ?? "").trim().toLowerCase();

function getAnchorPosition(anchorEl?: HTMLElement | null): { x: number; y: number } {
  if (!anchorEl) {
    return {
      x: Math.round(window.innerWidth * 0.5),
      y: Math.round(window.innerHeight * 0.4),
    };
  }
  const rect = anchorEl.getBoundingClientRect();
  return {
    x: Math.round(rect.left),
    y: Math.round(rect.bottom + 8),
  };
}

function PlaylistAddIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 12H3" />
      <path d="M16 6H3" />
      <path d="M16 18H3" />
      <path d="M18 9v6" />
      <path d="M21 12h-6" />
    </svg>
  );
}

function HeartIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  );
}

export function MusicItemMenuTriggerButton({
  target,
  className,
  restoreFocusId,
}: {
  target: MusicContextMenuTarget;
  className?: string;
  restoreFocusId?: string | null;
}) {
  const ctx = useContext(MusicItemMenuContext);
  if (!ctx) return null;

  return (
    <button
      type="button"
      tabIndex={-1}
      className={className ? `bp-music-item-more-btn ${className}` : "bp-music-item-more-btn"}
      aria-label="Opções"
      title="Opções (Menu)"
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        ctx.openMenu(target, {
          anchorEl: e.currentTarget,
          restoreFocusId,
        });
      }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="2" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="19" cy="12" r="2" />
      </svg>
    </button>
  );
}

export function useMusicItemMenuProps(
  target: MusicContextMenuTarget | null | undefined,
  focusId?: string
): {
  actions?: FocusItemActions;
  onContextMenu?: (e: ReactMouseEvent<HTMLElement>) => void;
} {
  const ctx = useContext(MusicItemMenuContext);

  return useMemo(() => {
    if (!ctx || !target) return {};
    return {
      actions: {
        primary: "auto",
        press: {
          start: (actionCtx) => {
            const id = focusId ?? actionCtx.itemId;
            const el =
              document.querySelector<HTMLElement>('[data-focused="true"]') ??
              (document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null);
            ctx.openMenu(target, { anchorEl: el, restoreFocusId: id });
          },
        },
      },
      onContextMenu: (e: ReactMouseEvent<HTMLElement>) => {
        e.preventDefault();
        e.stopPropagation();
        ctx.openMenu(target, {
          position: { x: e.clientX, y: e.clientY },
          restoreFocusId: focusId ?? null,
        });
      },
    };
  }, [ctx, target, focusId]);
}

export function MusicItemMenuProvider({
  handlers,
  children,
}: {
  handlers: MusicItemMenuHandlers;
  children: ReactNode;
}) {
  const { showSuccessToast, showErrorToast } = useBigPictureToast();
  const [menuState, setMenuState] = useState<{
    visible: boolean;
    target: MusicContextMenuTarget | null;
    position: { x: number; y: number };
    restoreFocusId: string | null;
  }>({
    visible: false,
    target: null,
    position: { x: 0, y: 0 },
    restoreFocusId: null,
  });

  const [pendingDeletePlaylist, setPendingDeletePlaylist] =
    useState<MusicPlaylist | null>(null);
  const [deletingPlaylist, setDeletingPlaylist] = useState(false);

  const openMenu = useCallback<MusicItemMenuContextValue["openMenu"]>(
    (target, options) => {
      const position = options?.position ?? getAnchorPosition(options?.anchorEl);
      setMenuState({
        visible: true,
        target,
        position,
        restoreFocusId: options?.restoreFocusId ?? null,
      });
    },
    []
  );

  const closeMenu = useCallback(() => {
    setMenuState((prev) => ({ ...prev, visible: false }));
  }, []);

  const findSavedArtist = useCallback(
    (name: string, id?: string) => {
      const targetName = norm(name);
      return handlers.savedArtists.find(
        (a) => (id && a.id === id) || (targetName && norm(a.name) === targetName)
      );
    },
    [handlers.savedArtists]
  );

  const findSavedAlbum = useCallback(
    (album: MusicAlbum) => {
      const tTitle = norm(album.title);
      const tArtist = norm(album.artist);
      return handlers.savedAlbums.find(
        (a) =>
          a.id === album.id ||
          (norm(a.title) === tTitle && (!tArtist || norm(a.artist) === tArtist))
      );
    },
    [handlers.savedAlbums]
  );

  const runAction = useCallback(
    async (fn: () => Promise<void>, successMsg: string) => {
      try {
        await fn();
        showSuccessToast(successMsg);
      } catch {
        showErrorToast("Não foi possível concluir a ação.");
      }
    },
    [showSuccessToast, showErrorToast]
  );

  const items = useMemo<ContextMenuItem[]>(() => {
    const target = menuState.target;
    if (!target) return [];

    if (target.kind === "track") {
      const { track, source, playlistId } = target;
      const list: ContextMenuItem[] = [
        {
          id: "add-to-playlist",
          label: "Adicionar à playlist",
          icon: <PlaylistAddIcon />,
          restoreFocusOnClose: false,
          onSelect: () => {
            handlers.onAddToPlaylist(track);
          },
        },
      ];

      if (track.artist?.trim()) {
        const savedArtist = findSavedArtist(track.artist);
        list.push({
          id: savedArtist ? "remove-artist" : "save-artist",
          label: savedArtist ? "Remover artista" : "Salvar artista",
          icon: <HeartIcon filled={Boolean(savedArtist)} />,
          danger: Boolean(savedArtist),
          onSelect: () =>
            savedArtist
              ? runAction(
                  () => handlers.onRemoveArtist(savedArtist.id),
                  `Artista "${savedArtist.name}" removido`
                )
              : runAction(
                  () =>
                    handlers.onSaveArtist({
                      id: `artist-${norm(track.artist).replace(/[^a-z0-9]+/g, "-")}`,
                      name: track.artist,
                      artworkUrl: track.artworkUrl,
                    }),
                  `Artista "${track.artist}" salvo`
                ),
        });
      }

      if (source === "continue") {
        list.push({
          id: "remove-continue",
          label: "Remover de Continuar Ouvindo",
          icon: <TrashIcon />,
          danger: true,
          onSelect: () =>
            runAction(
              () => handlers.onRemoveRecentlyPlayed(track.id),
              "Removido de Continuar Ouvindo"
            ),
        });
      } else if (source === "playlist" && playlistId) {
        list.push({
          id: "remove-from-playlist",
          label: "Remover da playlist",
          icon: <TrashIcon />,
          danger: true,
          onSelect: () =>
            runAction(
              () => handlers.onRemoveTrackFromPlaylist(playlistId, track.id),
              "Música removida da playlist"
            ),
        });
      } else if (
        source === "library" ||
        handlers.savedTracks.some((t) => t.id === track.id)
      ) {
        list.push({
          id: "remove-saved-track",
          label: "Remover das músicas",
          icon: <TrashIcon />,
          danger: true,
          onSelect: () =>
            runAction(
              () => handlers.onRemoveTrack(track.id),
              "Música removida da biblioteca"
            ),
        });
      }

      return list;
    }

    if (target.kind === "artist") {
      const saved = findSavedArtist(target.artist.name, target.artist.id);
      return [
        {
          id: saved ? "remove-artist" : "save-artist",
          label: saved ? "Remover artista" : "Salvar artista",
          icon: saved ? <TrashIcon /> : <HeartIcon />,
          danger: Boolean(saved),
          onSelect: () =>
            saved
              ? runAction(
                  () => handlers.onRemoveArtist(saved.id),
                  `Artista "${saved.name}" removido`
                )
              : runAction(
                  () => handlers.onSaveArtist(target.artist),
                  `Artista "${target.artist.name}" salvo`
                ),
        },
      ];
    }

    if (target.kind === "album") {
      const savedAlbum = findSavedAlbum(target.album);
      const list: ContextMenuItem[] = [
        {
          id: savedAlbum ? "remove-album" : "save-album",
          label: savedAlbum ? "Remover álbum" : "Salvar álbum",
          icon: savedAlbum ? <TrashIcon /> : <HeartIcon />,
          danger: Boolean(savedAlbum),
          onSelect: () =>
            savedAlbum
              ? runAction(
                  () => handlers.onRemoveAlbum(savedAlbum.id),
                  `Álbum "${savedAlbum.title}" removido`
                )
              : runAction(
                  () => handlers.onSaveAlbum(target.album),
                  `Álbum "${target.album.title}" salvo`
                ),
        },
      ];

      if (target.album.artist?.trim()) {
        const savedArtist = findSavedArtist(target.album.artist);
        list.push({
          id: savedArtist ? "remove-artist" : "save-artist",
          label: savedArtist ? "Remover artista" : "Salvar artista",
          icon: <HeartIcon filled={Boolean(savedArtist)} />,
          danger: Boolean(savedArtist),
          onSelect: () =>
            savedArtist
              ? runAction(
                  () => handlers.onRemoveArtist(savedArtist.id),
                  `Artista "${savedArtist.name}" removido`
                )
              : runAction(
                  () =>
                    handlers.onSaveArtist({
                      id: `artist-${norm(target.album.artist).replace(/[^a-z0-9]+/g, "-")}`,
                      name: target.album.artist,
                      artworkUrl: target.album.artworkUrl,
                    }),
                  `Artista "${target.album.artist}" salvo`
                ),
        });
      }

      return list;
    }

    if (target.kind === "playlist") {
      return [
        {
          id: "delete-playlist",
          label: "Apagar playlist",
          icon: <TrashIcon />,
          danger: true,
          restoreFocusOnClose: false,
          onSelect: () => {
            setPendingDeletePlaylist(target.playlist);
          },
        },
      ];
    }

    return [];
  }, [menuState.target, handlers, findSavedArtist, findSavedAlbum, runAction]);

  const confirmDeletePlaylist = async () => {
    if (!pendingDeletePlaylist || deletingPlaylist) return;
    setDeletingPlaylist(true);
    const title = pendingDeletePlaylist.title;
    try {
      await handlers.onDeletePlaylist(pendingDeletePlaylist.id);
      showSuccessToast(`Playlist "${title}" apagada`);
      setPendingDeletePlaylist(null);
    } catch {
      showErrorToast("Não foi possível apagar a playlist.");
    } finally {
      setDeletingPlaylist(false);
    }
  };

  return (
    <MusicItemMenuContext.Provider value={{ openMenu }}>
      {children}
      <ContextMenu
        visible={menuState.visible}
        position={menuState.position}
        items={items}
        onClose={closeMenu}
        restoreFocusId={menuState.restoreFocusId}
        ariaLabel="Opções de música"
      />
      <Modal
        visible={Boolean(pendingDeletePlaylist)}
        onClose={() => !deletingPlaylist && setPendingDeletePlaylist(null)}
        title="Apagar playlist?"
        description={
          pendingDeletePlaylist
            ? `Tem certeza que deseja apagar "${pendingDeletePlaylist.title}"? Esta ação não pode ser desfeita.`
            : undefined
        }
        initialFocusId="music-delete-playlist-cancel"
      >
        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end", marginTop: 16 }}>
          <Button
            focusId="music-delete-playlist-cancel"
            variant="secondary"
            disabled={deletingPlaylist}
            onClick={() => setPendingDeletePlaylist(null)}
          >
            Cancelar
          </Button>
          <Button
            focusId="music-delete-playlist-confirm"
            variant="danger"
            disabled={deletingPlaylist}
            onClick={() => void confirmDeletePlaylist()}
          >
            {deletingPlaylist ? "Apagando..." : "Apagar"}
          </Button>
        </div>
      </Modal>
    </MusicItemMenuContext.Provider>
  );
}
