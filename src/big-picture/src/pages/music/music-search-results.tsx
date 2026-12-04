import { useMemo } from "react";
import {
  BookmarkSimpleIcon,
  ListPlusIcon,
  PlayIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import type {
  MusicArtist,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";
import { MusicButton } from "./music-button";
import { HorizontalFocusGroup } from "../../components/common/horizontal-focus-group";

interface MusicSearchResultsProps {
  query: string;
  results: MusicTrack[];
  savedTrackIds: Set<string>;
  activeTrackId?: string;
  onClear: () => void;
  onPlayTrack: (track: MusicTrack, queue: MusicTrack[]) => void;
  onOpenArtist: (artist: MusicArtist) => void;
  onToggleSaveTrack: (track: MusicTrack, saved: boolean) => Promise<void>;
  onAddToPlaylist: (track: MusicTrack) => void;
}

function fmtDur(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export function MusicSearchResults({
  query,
  results,
  savedTrackIds,
  activeTrackId,
  onClear,
  onPlayTrack,
  onOpenArtist,
  onToggleSaveTrack,
  onAddToPlaylist,
}: MusicSearchResultsProps) {
  const topHit = results[0] ?? null;
  const topSongs = results.slice(0, 4);
  const moreSongs = results.slice(4);

  const artists = useMemo(() => {
    const seen = new Set<string>();
    const out: MusicArtist[] = [];
    for (const t of results) {
      const name = (t.artist || "").trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({
        id: t.artistId || `artist-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        name,
        artworkUrl: t.artworkUrl,
      });
      if (out.length >= 8) break;
    }
    return out;
  }, [results]);

  return (
    <section className="bp-music-section bp-music-search-editorial">
      <div className="bp-music-section__header">
        <h2>Resultados para “{query}”</h2>
        <MusicButton
          type="button"
          className="bp-music-text-btn"
          onClick={onClear}
        >
          Limpar busca
        </MusicButton>
      </div>

      {results.length === 0 ? null : (
        <>
          <div className="bp-music-search-editorial__top">
            {topHit && (
              <div className="bp-music-search-editorial__best">
                <h3>Melhor resultado</h3>
                <MusicButton
                  type="button"
                  className="bp-music-best-card"
                  menuTarget={{ kind: "track", track: topHit, source: "search" }}
                  onClick={() => onPlayTrack(topHit, results)}
                >
                  <img src={topHit.artworkUrl} alt={topHit.title} />
                  <strong>{topHit.title}</strong>
                  <span>Música • {topHit.artist}</span>
                  <span className="bp-sonora-card__play-fab" aria-hidden="true">
                    <PlayIcon size={20} weight="fill" />
                  </span>
                </MusicButton>
              </div>
            )}

            <div className="bp-music-search-editorial__songs">
              <h3>Músicas</h3>
              <div className="bp-music-track-rows">
                {topSongs.map((track) => {
                  const saved = savedTrackIds.has(track.id);
                  const isCurrent = activeTrackId === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`bp-music-track-row ${isCurrent ? "is-playing" : ""}`}
                    >
                      <MusicButton
                        type="button"
                        className="bp-music-track-row__main"
                        menuTarget={{ kind: "track", track, source: "search" }}
                        onClick={() => onPlayTrack(track, results)}
                      >
                        <img src={track.artworkUrl} alt={track.title} />
                        <div className="bp-music-track-row__info">
                          <strong>{track.title}</strong>
                          <span>{track.artist}</span>
                        </div>
                      </MusicButton>
                      {track.durationSec > 0 && (
                        <span className="bp-music-track-row__dur">
                          {fmtDur(track.durationSec)}
                        </span>
                      )}
                      <MusicButton
                        type="button"
                        className="bp-music-track-row__action"
                        title={saved ? "Remover da Biblioteca" : "Salvar música"}
                        onClick={() => void onToggleSaveTrack(track, saved)}
                      >
                        <BookmarkSimpleIcon
                          size={17}
                          weight={saved ? "fill" : "regular"}
                        />
                      </MusicButton>
                      <MusicButton
                        type="button"
                        className="bp-music-track-row__action"
                        title="Adicionar à playlist"
                        onClick={() => onAddToPlaylist(track)}
                      >
                        <ListPlusIcon size={17} />
                      </MusicButton>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {artists.length > 0 && (
            <div className="bp-music-search-editorial__artists">
              <h3>Artistas</h3>
              <HorizontalFocusGroup
                asChild
                regionId="music-search-artists-carousel"
                autoScrollMode="item"
              >
              <div className="bp-music-carousel">
                {artists.map((art) => (
                  <MusicButton
                    key={art.id}
                    type="button"
                    className="bp-music-yt-card bp-music-yt-card--artist"
                    menuTarget={{ kind: "artist", artist: art }}
                    onClick={() => onOpenArtist(art)}
                  >
                    <div className="bp-music-yt-card__art">
                      {art.artworkUrl ? (
                        <img src={art.artworkUrl} alt={art.name} />
                      ) : (
                        <UserCircleIcon size={40} />
                      )}
                    </div>
                    <strong>{art.name}</strong>
                    <span>Artista</span>
                  </MusicButton>
                ))}
              </div>
              </HorizontalFocusGroup>
            </div>
          )}

          {moreSongs.length > 0 && (
            <div className="bp-music-search-editorial__more">
              <h3>Mais resultados</h3>
              <div className="bp-music-track-rows">
                {moreSongs.map((track) => {
                  const saved = savedTrackIds.has(track.id);
                  return (
                    <div key={track.id} className="bp-music-track-row">
                      <MusicButton
                        type="button"
                        className="bp-music-track-row__main"
                        menuTarget={{ kind: "track", track, source: "search" }}
                        onClick={() => onPlayTrack(track, results)}
                      >
                        <img src={track.artworkUrl} alt={track.title} />
                        <div className="bp-music-track-row__info">
                          <strong>{track.title}</strong>
                          <span>{track.artist}</span>
                        </div>
                      </MusicButton>
                      {track.durationSec > 0 && (
                        <span className="bp-music-track-row__dur">
                          {fmtDur(track.durationSec)}
                        </span>
                      )}
                      <MusicButton
                        type="button"
                        className="bp-music-track-row__action"
                        title={saved ? "Salvo" : "Salvar música"}
                        onClick={() => void onToggleSaveTrack(track, saved)}
                      >
                        <BookmarkSimpleIcon
                          size={17}
                          weight={saved ? "fill" : "regular"}
                        />
                      </MusicButton>
                      <MusicButton
                        type="button"
                        className="bp-music-track-row__action"
                        title="Adicionar à playlist"
                        onClick={() => onAddToPlaylist(track)}
                      >
                        <ListPlusIcon size={17} />
                      </MusicButton>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
