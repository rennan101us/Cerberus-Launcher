import { musicErrorMessage } from "./music-errors";
import { MusicButton } from "./music-button";
import { musicUiCache } from "./music-ui-cache";
import { useEffect, useMemo, useState } from "react";
import { GridFocusGroup } from "../../components/common/grid-focus-group";
import { HorizontalFocusGroup } from "../../components/common/horizontal-focus-group";
import { VerticalFocusGroup } from "../../components/common/vertical-focus-group";
import { NavigationService } from "../../services";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowsDownUpIcon,
  ArrowsOutSimpleIcon,
  BookmarkSimpleIcon,
  CheckIcon,
  ListPlusIcon,
  PencilSimpleIcon,
  PlayIcon,
  RadioIcon,
  ShuffleIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";
import type {
  MusicAlbum,
  MusicArtist,
  MusicArtistDetails,
  MusicArtistVideo,
  MusicPlaylist,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";

export type MusicDetailTarget =
  | { kind: "artist"; artist: MusicArtist }
  | { kind: "album"; album: MusicAlbum }
  | { kind: "playlist"; playlist: MusicPlaylist };

interface MusicDetailViewProps {
  target: MusicDetailTarget;
  savedArtists: MusicArtist[];
  savedAlbums: MusicAlbum[];
  onBack: () => void;
  onPlayTrack: (track: MusicTrack, queue: MusicTrack[]) => void;
  onOpenVideoFullscreen?: (video: MusicArtistVideo) => void;
  onOpenArtist?: (artist: MusicArtist) => void;
  onOpenAlbum: (album: MusicAlbum) => void;
  onOpenPlaylistPicker: (tracks: MusicTrack[], title?: string) => void;
  onSaveArtist: (artist: MusicArtist) => Promise<void>;
  onRemoveArtist: (artistId: string) => Promise<void>;
  onSaveAlbum: (album: MusicAlbum) => Promise<void>;
  onRemoveAlbum: (albumId: string) => Promise<void>;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  onReorderPlaylist: (playlistId: string, orderedIds: string[]) => Promise<void>;
  onRenamePlaylist?: (playlistId: string, newTitle: string) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
}

function fmtDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export function MusicDetailView({
  target,
  savedArtists,
  savedAlbums,
  onBack,
  onPlayTrack,
  onOpenVideoFullscreen,
  onOpenArtist,
  onOpenAlbum,
  onOpenPlaylistPicker,
  onSaveArtist,
  onRemoveArtist,
  onSaveAlbum,
  onRemoveAlbum,
  onRemoveTrackFromPlaylist,
  onReorderPlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
}: MusicDetailViewProps) {
  const [artistDetails, setArtistDetails] = useState<MusicArtistDetails | null>(null);
  const [albumDetails, setAlbumDetails] = useState<MusicAlbum | null>(null);
  const [, setCatalogueError] = useState<string | null>(null);
  const [reload] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sortMode, setSortMode] = useState<"manual" | "title" | "artist">("manual");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  useEffect(() => {
    let active = true;
    setCatalogueError(null);
    if (target.kind === "artist") {
      const cacheKey = `${target.artist.name.toLowerCase()}:${target.artist.id ?? ""}`;
      const cached = reload === 0 ? musicUiCache.artistDetails.get(cacheKey) : undefined;
      if (cached) {
        setArtistDetails(cached);
        setLoading(false);
        return () => {
          active = false;
        };
      }
      setLoading(true);
      setArtistDetails(null);
      window.electron
        .musicGetArtistDetails(target.artist.name, target.artist.id)
        .then((res) => {
          if (active) {
            musicUiCache.artistDetails.set(cacheKey, res);
            setArtistDetails(res);
          }
        })
        .catch((error) => {
          if (active) setCatalogueError(musicErrorMessage(error, "Não foi possível carregar o catálogo completo."));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else if (target.kind === "album") {
      const cacheKey = `${target.album.title.toLowerCase()}:${target.album.artist.toLowerCase()}:${target.album.id ?? ""}`;
      const cached = reload === 0 ? musicUiCache.albumDetails.get(cacheKey) : undefined;
      if (cached) {
        setAlbumDetails(cached);
        setLoading(false);
        return () => {
          active = false;
        };
      }
      setLoading(true);
      setAlbumDetails(target.album);
      window.electron
        .musicGetAlbumDetails(
          target.album.title,
          target.album.artist,
          target.album.tracks,
          target.album.id
        )
        .then((res) => {
          if (active) {
            musicUiCache.albumDetails.set(cacheKey, res);
            setAlbumDetails(res);
          }
        })
        .catch((error) => {
          if (active) setCatalogueError(musicErrorMessage(error, "Não foi possível carregar o catálogo completo."));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [target, reload]);

  useEffect(() => {
    if (target.kind !== "artist") return;
    const hasTopTracks = (artistDetails?.topTracks?.length ?? 0) > 0;
    const raf = requestAnimationFrame(() => {
      const nav = NavigationService.getInstance();
      const current = nav.getCurrentFocusId();
      const detailRoot = document.querySelector(
        '[data-focus-region-id="music-artist-detail"]'
      );
      const currentEl = current ? document.getElementById(current) : null;
      if (currentEl && detailRoot?.contains(currentEl)) {
        if (hasTopTracks && current === "music-artist-hero-save") {
          nav.setFocus("music-artist-hero-shuffle");
        }
        return;
      }
      const targetId = hasTopTracks
        ? "music-artist-hero-shuffle"
        : "music-artist-hero-save";
      if (!nav.setFocus(targetId)) {
        nav.setFocusRegion("music-artist-detail", "down", {
          preferRememberedFocus: false,
        });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [target, artistDetails?.topTracks?.length]);

  const openVideoInPip = (video: MusicArtistVideo) => {
    const match =
      video.id && /^[a-zA-Z0-9_-]{11}$/.test(video.id)
        ? video.id
        : video.url.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1];
    if (match) {
      void window.electron.openPipVideo(match, video.title);
    }
  };

  if (target.kind === "artist") {
    const art = target.artist;
    const isSaved = savedArtists.some(
      (a) => a.id === art.id || a.name.toLowerCase() === art.name.toLowerCase()
    );
    const savedMatch = savedArtists.find(
      (a) => a.id === art.id || a.name.toLowerCase() === art.name.toLowerCase()
    );
    const topTracks = artistDetails?.topTracks ?? [];
    const albums = artistDetails?.albums ?? [];
    const videos = artistDetails?.videos ?? [];
    const liveShows = artistDetails?.liveShows ?? [];
    const similarArtists = artistDetails?.similarArtists ?? [];
    const heroImg = artistDetails?.bannerUrl || art.artworkUrl;

    return (
      <VerticalFocusGroup
        asChild
        regionId="music-artist-detail"
        autoScrollMode="item"
      >
      <div className="bp-music-detail bp-music-detail--artist">
        <section
          className="bp-music-artist-hero"
          style={heroImg ? { backgroundImage: `url(${heroImg})` } : undefined}
        >
          <div className="bp-music-artist-hero__scrim" />
          <div className="bp-music-artist-hero__content">
            <h1>{art.name}</h1>
            <HorizontalFocusGroup
              asChild
              regionId="music-artist-hero-actions"
              autoScrollMode="region"
            >
            <div className="bp-music-artist-hero__actions">
              <MusicButton
                type="button"
                focusId="music-artist-hero-shuffle"
                className="bp-music-pill is-white"
                disabled={topTracks.length === 0}
                onClick={() => {
                  const shuffled = [...topTracks].sort(() => Math.random() - 0.5);
                  if (shuffled[0]) onPlayTrack(shuffled[0], shuffled);
                }}
              >
                <ShuffleIcon size={17} />
                <span>Aleatório</span>
              </MusicButton>
              <MusicButton
                type="button"
                focusId="music-artist-hero-mix"
                className="bp-music-pill is-white"
                disabled={topTracks.length === 0}
                onClick={() => {
                  if (topTracks[0]) onPlayTrack(topTracks[0], topTracks);
                }}
              >
                <RadioIcon size={17} />
                <span>Mix</span>
              </MusicButton>
              <MusicButton
                type="button"
                focusId="music-artist-hero-save"
                className={`bp-music-pill ${isSaved ? "is-outline is-saved" : "is-outline"}`}
                onClick={() => {
                  if (isSaved && savedMatch) {
                    void onRemoveArtist(savedMatch.id);
                  } else {
                    void onSaveArtist({
                      ...art,
                      id: artistDetails?.id || art.id,
                      artworkUrl: heroImg || art.artworkUrl,
                    });
                  }
                }}
              >
                <BookmarkSimpleIcon size={17} weight={isSaved ? "fill" : "regular"} />
                <span>{isSaved ? "Salvo" : "Salvar Artista"}</span>
              </MusicButton>
            </div>
            </HorizontalFocusGroup>
          </div>
        </section>

        <section className="bp-music-detail-section">
          <h2>Músicas</h2>
          {loading && topTracks.length === 0 ? (
            <p className="bp-music-empty">Carregando músicas...</p>
          ) : (
            <GridFocusGroup
              regionId="music-artist-tracks"
              autoScrollMode="row"
              className="bp-music-track-grid-horizontal"
            >
              {topTracks.map((track) => (
                <div key={track.id} className="bp-music-track-row is-compact">
                  <MusicButton
                    type="button"
                    className="bp-music-track-row__main"
                    menuTarget={{ kind: "track", track, source: "detail" }}
                    onClick={() => onPlayTrack(track, topTracks)}
                  >
                    <img src={track.artworkUrl} alt={track.title} />
                    <div className="bp-music-track-row__info">
                      <div className="bp-music-track-row__title-line">
                        <strong>{track.title}</strong>
                        {track.isNew && (
                          <span className="bp-music-track-row__new-badge">
                            NOVO
                          </span>
                        )}
                      </div>
                      <span>{track.album || track.artist}</span>
                    </div>
                  </MusicButton>
                  <MusicButton
                    type="button"
                    className="bp-music-track-row__action"
                    title="Adicionar à playlist"
                    onClick={() => onOpenPlaylistPicker([track])}
                  >
                    <ListPlusIcon size={17} />
                  </MusicButton>
                </div>
              ))}
            </GridFocusGroup>
          )}
        </section>

        {albums.length > 0 && (
          <section className="bp-music-detail-section">
            <h2>Álbuns e lançamentos</h2>
            <HorizontalFocusGroup
              asChild
              regionId="music-artist-albums"
              autoScrollMode="item"
            >
            <div className="bp-music-carousel">
              {albums.map((alb) => (
                <MusicButton
                  key={alb.id}
                  type="button"
                  className="bp-music-yt-card"
                  menuTarget={{ kind: "album", album: alb }}
                  onClick={() => onOpenAlbum(alb)}
                >
                  <div className="bp-music-yt-card__art">
                    <img src={alb.artworkUrl} alt={alb.title} />
                  </div>
                  <strong>{alb.title}</strong>
                  <span>{alb.year || "Álbum"} • {alb.artist}</span>
                </MusicButton>
              ))}
            </div>
            </HorizontalFocusGroup>
          </section>
        )}

        {videos.length > 0 && (
          <section className="bp-music-detail-section">
            <h2>Vídeos</h2>
            <HorizontalFocusGroup
              asChild
              regionId="music-artist-videos"
              autoScrollMode="item"
            >
            <div className="bp-music-carousel bp-music-carousel--videos">
              {videos.map((vid) => (
                <div key={vid.id} className="bp-music-yt-card-wrap bp-music-yt-card-wrap--video">
                  <MusicButton
                    type="button"
                    className="bp-music-yt-card bp-music-yt-card--video"
                    onClick={() => openVideoInPip(vid)}
                  >
                    <div className="bp-music-yt-card__art is-video">
                      <img src={vid.thumbnailUrl} alt={vid.title} />
                      <span className="bp-music-yt-card__play-badge">
                        <PlayIcon size={20} weight="fill" />
                      </span>
                    </div>
                    <strong>{vid.title}</strong>
                    <span>{vid.artist}</span>
                  </MusicButton>
                  {onOpenVideoFullscreen && (
                    <MusicButton
                      type="button"
                      className="bp-music-yt-card__quick-add"
                      title="Expandir com letras"
                      onClick={() => onOpenVideoFullscreen(vid)}
                    >
                      <ArrowsOutSimpleIcon size={15} />
                    </MusicButton>
                  )}
                </div>
              ))}
            </div>
            </HorizontalFocusGroup>
          </section>
        )}
        {liveShows.length > 0 && (
          <section className="bp-music-detail-section">
            <h2>Shows e Lives</h2>
            <HorizontalFocusGroup
              asChild
              regionId="music-artist-live"
              autoScrollMode="item"
            >
            <div className="bp-music-carousel bp-music-carousel--videos">
              {liveShows.map((vid) => (
                <div key={`live-${vid.id}`} className="bp-music-yt-card-wrap bp-music-yt-card-wrap--video">
                  <MusicButton
                    type="button"
                    className="bp-music-yt-card bp-music-yt-card--video"
                    onClick={() => openVideoInPip(vid)}
                  >
                    <div className="bp-music-yt-card__art is-video">
                      <img src={vid.thumbnailUrl} alt={vid.title} />
                      <span className="bp-music-yt-card__play-badge">
                        <PlayIcon size={20} weight="fill" />
                      </span>
                    </div>
                    <strong>{vid.title}</strong>
                    <span>{vid.artist}</span>
                  </MusicButton>
                  {onOpenVideoFullscreen && (
                    <MusicButton
                      type="button"
                      className="bp-music-yt-card__quick-add"
                      title="Expandir com letras"
                      onClick={() => onOpenVideoFullscreen(vid)}
                    >
                      <ArrowsOutSimpleIcon size={15} />
                    </MusicButton>
                  )}
                </div>
              ))}
            </div>
            </HorizontalFocusGroup>
          </section>
        )}

        {similarArtists.length > 0 && (
          <section
            className="bp-music-detail-section"
            aria-label="Artistas Similares"
          >
            <h2>Artistas Similares</h2>
            <HorizontalFocusGroup
              asChild
              regionId="music-artist-similar"
              autoScrollMode="item"
            >
            <div className="bp-music-carousel">
              {similarArtists.map((similar) => (
                <MusicButton
                  key={similar.id}
                  type="button"
                  className="bp-music-yt-card bp-music-yt-card--artist"
                  onClick={() => onOpenArtist?.(similar)}
                >
                  <div className="bp-music-yt-card__art">
                    {similar.artworkUrl ? (
                      <img src={similar.artworkUrl} alt={similar.name} loading="lazy" />
                    ) : (
                      <div className="bp-music-yt-card__placeholder">
                        {similar.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <strong>{similar.name}</strong>
                  <span>Artista</span>
                </MusicButton>
              ))}
            </div>
            </HorizontalFocusGroup>
          </section>
        )}
      </div>
      </VerticalFocusGroup>
    );
  }

  if (target.kind === "album") {
    const alb = albumDetails || target.album;
    const tracks = alb.tracks ?? [];
    const isSaved = savedAlbums.some(
      (a) =>
        a.id === alb.id ||
        (a.title.toLowerCase() === alb.title.toLowerCase() &&
          a.artist.toLowerCase() === alb.artist.toLowerCase())
    );
    const savedMatch = savedAlbums.find(
      (a) =>
        a.id === alb.id ||
        (a.title.toLowerCase() === alb.title.toLowerCase() &&
          a.artist.toLowerCase() === alb.artist.toLowerCase())
    );

    return (
      <div className="bp-music-detail">
        <div className="bp-music-split-view">
          <aside className="bp-music-split-view__left">
            <span className="bp-music-split-view__artist-chip">{alb.artist}</span>
            <div className="bp-music-split-view__cover">
              {alb.artworkUrl && <img src={alb.artworkUrl} alt={alb.title} />}
            </div>
            <h1>{alb.title}</h1>
            <p className="bp-music-split-view__meta">
              {alb.year || "Álbum"} • {tracks.length} músicas
            </p>
            <div className="bp-music-split-view__actions">
              <MusicButton
                type="button"
                className="bp-music-circle-btn"
                title={isSaved ? "Remover álbum da biblioteca" : "Salvar álbum"}
                onClick={() => {
                  if (isSaved && savedMatch) {
                    void onRemoveAlbum(savedMatch.id);
                  } else {
                    void onSaveAlbum(alb);
                  }
                }}
              >
                <BookmarkSimpleIcon size={20} weight={isSaved ? "fill" : "regular"} />
              </MusicButton>
              <MusicButton
                type="button"
                className="bp-music-circle-btn"
                title="Enviar álbum inteiro para playlist"
                disabled={tracks.length === 0}
                onClick={() =>
                  onOpenPlaylistPicker(tracks, `Enviar "${alb.title}" para playlist`)
                }
              >
                <ListPlusIcon size={20} />
              </MusicButton>
            </div>
          </aside>

          <div className="bp-music-split-view__right">
            {loading && tracks.length === 0 ? (
              <p className="bp-music-empty">Carregando faixas do álbum...</p>
            ) : (
              <div className="bp-music-track-rows">
                {tracks.map((track, idx) => (
                  <div key={`${track.id}-${idx}`} className="bp-music-track-row">
                    <span className="bp-music-track-row__num">{idx + 1}</span>
                    <MusicButton
                      type="button"
                      className="bp-music-track-row__main"
                      menuTarget={{ kind: "track", track, source: "detail" }}
                      onClick={() => onPlayTrack(track, tracks)}
                    >
                      <div className="bp-music-track-row__info">
                        <strong>{track.title}</strong>
                        <span>{track.artist}</span>
                      </div>
                    </MusicButton>
                    {track.durationSec > 0 && (
                      <span className="bp-music-track-row__dur">
                        {fmtDuration(track.durationSec)}
                      </span>
                    )}
                    <MusicButton
                      type="button"
                      className="bp-music-track-row__action"
                      title="Adicionar à playlist"
                      onClick={() => onOpenPlaylistPicker([track])}
                    >
                      <ListPlusIcon size={18} />
                    </MusicButton>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Playlist view (4-cover mosaic + Ordenar + manual reorder + remove)
  const pl = target.playlist;
  const rawTracks = pl.tracks ?? [];
  const displayedTracks = useMemo(() => {
    if (sortMode === "title") {
      return [...rawTracks].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortMode === "artist") {
      return [...rawTracks].sort((a, b) => a.artist.localeCompare(b.artist));
    }
    return rawTracks;
  }, [rawTracks, sortMode]);

  const mosaicCovers = useMemo(() => {
    const unique: string[] = [];
    for (const t of rawTracks) {
      if (t.artworkUrl && !unique.includes(t.artworkUrl)) {
        unique.push(t.artworkUrl);
      }
      if (unique.length >= 4) break;
    }
    return unique;
  }, [rawTracks]);

  const moveTrack = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= rawTracks.length || fromIdx === toIdx) return;
    const next = [...rawTracks];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setSortMode("manual");
    void onReorderPlaylist(
      pl.id,
      next.map((t) => t.id)
    );
  };

  return (
    <div className="bp-music-detail">
      <div className="bp-music-split-view">
        <aside className="bp-music-split-view__left">
          <div
            className={`bp-music-split-view__cover ${mosaicCovers.length >= 4 ? "is-mosaic" : ""}`}
          >
            {mosaicCovers.length >= 4 ? (
              mosaicCovers.slice(0, 4).map((src, idx) => (
                <img key={idx} src={src} alt="" />
              ))
            ) : mosaicCovers[0] || pl.artworkUrl ? (
              <img src={mosaicCovers[0] || pl.artworkUrl} alt={pl.title} />
            ) : (
              <div className="bp-music-split-view__cover-empty">Playlist</div>
            )}
          </div>
          {editingTitle ? (
            <div className="bp-music-playlist-rename">
              <input
                type="text"
                value={titleDraft}
                autoFocus
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && titleDraft.trim()) {
                    void onRenamePlaylist?.(pl.id, titleDraft.trim()).then(() =>
                      setEditingTitle(false)
                    );
                  }
                  if (e.key === "Escape") setEditingTitle(false);
                }}
                aria-label="Novo nome da playlist"
              />
              <MusicButton
                type="button"
                className="bp-music-circle-btn"
                title="Salvar nome"
                disabled={!titleDraft.trim()}
                onClick={() => {
                  if (titleDraft.trim()) {
                    void onRenamePlaylist?.(pl.id, titleDraft.trim()).then(() =>
                      setEditingTitle(false)
                    );
                  }
                }}
              >
                <CheckIcon size={18} />
              </MusicButton>
              <MusicButton
                type="button"
                className="bp-music-circle-btn"
                title="Cancelar"
                onClick={() => setEditingTitle(false)}
              >
                <XIcon size={18} />
              </MusicButton>
            </div>
          ) : (
            <h1>{pl.title}</h1>
          )}
          <p className="bp-music-split-view__meta">
            Playlist • {rawTracks.length} {rawTracks.length === 1 ? "item" : "itens"}
          </p>
          <div className="bp-music-split-view__actions">
            <MusicButton
              type="button"
              className="bp-music-circle-btn"
              title="Renomear playlist"
              onClick={() => {
                setTitleDraft(pl.title);
                setEditingTitle(true);
              }}
            >
              <PencilSimpleIcon size={20} />
            </MusicButton>
            <MusicButton
              type="button"
              className="bp-music-circle-btn is-danger"
              title="Excluir playlist"
              onClick={() => {
                void onDeletePlaylist(pl.id).then(onBack);
              }}
            >
              <TrashIcon size={20} />
            </MusicButton>
          </div>
        </aside>

        <div className="bp-music-split-view__right">
          <div className="bp-music-playlist-sort">
            <ArrowsDownUpIcon size={16} />
            <span>Ordenar:</span>
            <MusicButton
              type="button"
              className={sortMode === "manual" ? "is-active" : ""}
              onClick={() => setSortMode("manual")}
            >
              Manual
            </MusicButton>
            <MusicButton
              type="button"
              className={sortMode === "title" ? "is-active" : ""}
              onClick={() => setSortMode("title")}
            >
              Título
            </MusicButton>
            <MusicButton
              type="button"
              className={sortMode === "artist" ? "is-active" : ""}
              onClick={() => setSortMode("artist")}
            >
              Artista
            </MusicButton>
          </div>

          {displayedTracks.length === 0 ? (
            <p className="bp-music-empty">
              Esta playlist está vazia. Adicione músicas a partir de qualquer artista, álbum ou busca.
            </p>
          ) : (
            <div className="bp-music-track-rows">
              {displayedTracks.map((track, idx) => (
                <div
                  key={`${track.id}-${idx}`}
                  className="bp-music-track-row"
                  draggable={sortMode === "manual"}
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => {
                    if (sortMode === "manual") e.preventDefault();
                  }}
                  onDrop={() => {
                    if (sortMode === "manual" && dragIdx !== null) {
                      moveTrack(dragIdx, idx);
                    }
                    setDragIdx(null);
                  }}
                >
                  <MusicButton
                    type="button"
                    className="bp-music-track-row__main"
                    menuTarget={{
                      kind: "track",
                      track,
                      source: "playlist",
                      playlistId: pl.id,
                    }}
                    onClick={() => onPlayTrack(track, displayedTracks)}
                  >
                    <img src={track.artworkUrl} alt={track.title} />
                    <div className="bp-music-track-row__info">
                      <strong>{track.title}</strong>
                      <span>
                        {track.artist}
                        {track.album ? ` • ${track.album}` : ""}
                      </span>
                    </div>
                  </MusicButton>
                  {sortMode === "manual" && (
                    <div className="bp-music-track-row__reorder">
                      <MusicButton
                        type="button"
                        className="bp-music-track-row__action"
                        title="Mover para cima"
                        disabled={idx === 0}
                        onClick={() => moveTrack(idx, idx - 1)}
                      >
                        <ArrowUpIcon size={15} />
                      </MusicButton>
                      <MusicButton
                        type="button"
                        className="bp-music-track-row__action"
                        title="Mover para baixo"
                        disabled={idx === displayedTracks.length - 1}
                        onClick={() => moveTrack(idx, idx + 1)}
                      >
                        <ArrowDownIcon size={15} />
                      </MusicButton>
                    </div>
                  )}
                  <MusicButton
                    type="button"
                    className="bp-music-track-row__action is-danger"
                    title="Remover da playlist"
                    onClick={() => void onRemoveTrackFromPlaylist(pl.id, track.id)}
                  >
                    <TrashIcon size={17} />
                  </MusicButton>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
