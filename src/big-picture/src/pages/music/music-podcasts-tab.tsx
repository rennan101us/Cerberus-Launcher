import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftIcon,
  ArrowsOutSimpleIcon,
  BookmarkSimpleIcon,
  HeadphonesIcon,
  PlayIcon,
  VideoCameraIcon,
} from "@phosphor-icons/react";
import type {
  MusicArtistVideo,
  MusicPodcastChannel,
  MusicPodcastDetails,
  MusicPodcastEpisode,
  MusicPodcastShelf,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";
import { MusicButton } from "./music-button";
import { musicUiCache } from "./music-ui-cache";
import { GridFocusGroup } from "../../components/common/grid-focus-group";
import { HorizontalFocusGroup } from "../../components/common/horizontal-focus-group";

interface MusicPodcastsTabProps {
  searchQuery?: string;
  onPlayTrack: (track: MusicTrack, queue: MusicTrack[]) => void;
  onOpenVideoFullscreen: (video: MusicArtistVideo) => void;
}

function fmtDur(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

function fmtDate(iso?: string): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function MusicPodcastsTab({
  searchQuery,
  onPlayTrack,
  onOpenVideoFullscreen,
}: MusicPodcastsTabProps) {
  const [subTab, setSubTab] = useState<"discover" | "saved">("discover");
  const [shelves, setShelves] = useState<MusicPodcastShelf[]>(
    () => musicUiCache.podcastShelves ?? []
  );
  const [page, setPage] = useState(() => musicUiCache.podcastPage);
  const [loading, setLoading] = useState(!musicUiCache.podcastShelves);
  const [loadingMore, setLoadingMore] = useState(false);

  const [savedPodcasts, setSavedPodcasts] = useState<MusicPodcastChannel[]>(
    () => musicUiCache.savedPodcasts ?? []
  );
  const [savedFeed, setSavedFeed] = useState<MusicPodcastEpisode[]>(
    () => musicUiCache.savedPodcastFeed ?? []
  );
  const [loadingFeed, setLoadingFeed] = useState(false);

  const [selectedPodcast, setSelectedPodcast] =
    useState<MusicPodcastChannel | null>(null);
  const [podcastDetails, setPodcastDetails] =
    useState<MusicPodcastDetails | null>(null);
  const [detailsPage, setDetailsPage] = useState(0);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [episodeFormat, setEpisodeFormat] = useState<"video" | "audio">("video");

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const refreshSaved = useCallback(async () => {
    if (musicUiCache.savedPodcasts) {
      setSavedPodcasts(musicUiCache.savedPodcasts);
      return musicUiCache.savedPodcasts;
    }
    const list = await window.electron.musicGetSavedPodcasts();
    musicUiCache.savedPodcasts = list;
    setSavedPodcasts(list);
    return list;
  }, []);

  useEffect(() => {
    void refreshSaved();
  }, [refreshSaved]);

  useEffect(() => {
    const q = searchQuery?.trim() || undefined;
    if (!q && musicUiCache.podcastShelves && musicUiCache.podcastShelves.length > 0) {
      setShelves(musicUiCache.podcastShelves);
      setPage(musicUiCache.podcastPage);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setPage(0);
    window.electron
      .musicDiscoverPodcasts(0, q)
      .then((res) => {
        if (active) {
          if (!q) {
            musicUiCache.podcastShelves = res;
            musicUiCache.podcastPage = 0;
          }
          setShelves(res);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [searchQuery]);

  useEffect(() => {
    if (subTab !== "saved" || savedPodcasts.length === 0) {
      setSavedFeed([]);
      return;
    }
    if (musicUiCache.savedPodcastFeed && musicUiCache.savedPodcastFeed.length > 0) {
      setSavedFeed(musicUiCache.savedPodcastFeed);
      return;
    }
    let active = true;
    setLoadingFeed(true);
    window.electron
      .musicGetSavedPodcastsFeed()
      .then((eps) => {
        if (active) {
          musicUiCache.savedPodcastFeed = eps;
          setSavedFeed(eps);
        }
      })
      .finally(() => {
        if (active) setLoadingFeed(false);
      });
    return () => {
      active = false;
    };
  }, [subTab, savedPodcasts.length]);

  const loadNextDiscoverPage = useCallback(async () => {
    if (loadingMore || loading || searchQuery?.trim()) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const more = await window.electron.musicDiscoverPodcasts(nextPage);
      if (more.length > 0) {
        setShelves((prev) => {
          const next = [...prev, ...more];
          musicUiCache.podcastShelves = next;
          musicUiCache.podcastPage = nextPage;
          return next;
        });
        setPage(nextPage);
      }
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, loading, page, searchQuery]);

  useEffect(() => {
    if (subTab !== "discover" || selectedPodcast || !sentinelRef.current) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadNextDiscoverPage();
        }
      },
      { rootMargin: "320px" }
    );
    obs.observe(sentinelRef.current);
    return () => obs.disconnect();
  }, [subTab, selectedPodcast, loadNextDiscoverPage]);

  useEffect(() => {
    if (!selectedPodcast) return;
    let active = true;
    setDetailsLoading(true);
    window.electron
      .musicGetPodcastDetails(selectedPodcast, detailsPage)
      .then((details) => {
        if (!active) return;
        setPodcastDetails(details);
        if (
          detailsPage === 0 &&
          details.videoEpisodes.length === 0 &&
          details.audioEpisodes.length > 0
        ) {
          setEpisodeFormat("audio");
        }
      })
      .finally(() => {
        if (active) setDetailsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPodcast, detailsPage]);

  const isSaved = (pod: MusicPodcastChannel) =>
    savedPodcasts.some(
      (p) => p.id === pod.id || p.name.toLowerCase() === pod.name.toLowerCase()
    );

  const toggleSavePodcast = async (pod: MusicPodcastChannel) => {
    if (isSaved(pod)) {
      const match = savedPodcasts.find(
        (p) => p.id === pod.id || p.name.toLowerCase() === pod.name.toLowerCase()
      );
      if (match) {
        const next = await window.electron.musicRemovePodcast(match.id);
        musicUiCache.savedPodcasts = next;
        musicUiCache.savedPodcastFeed = null;
        setSavedPodcasts(next);
      }
    } else {
      const next = await window.electron.musicSavePodcast(pod);
      musicUiCache.savedPodcasts = next;
      musicUiCache.savedPodcastFeed = null;
      setSavedPodcasts(next);
    }
  };

  const playEpisode = (ep: MusicPodcastEpisode, all: MusicPodcastEpisode[]) => {
    if (ep.format === "video" && ep.videoUrl) {
      const ytId =
        /^[a-zA-Z0-9_-]{11}$/.test(ep.id)
          ? ep.id
          : ep.videoUrl.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1];
      if (ytId) {
        void window.electron.openPipVideo(ytId, ep.title);
        return;
      }
    }
    const asTrack: MusicTrack = {
      id: ep.id,
      title: ep.title,
      artist: ep.podcastName,
      durationSec: ep.durationSec,
      artworkUrl: ep.artworkUrl,
      source: "ytmusic",
    };
    const queue: MusicTrack[] = all.map((item) => ({
      id: item.id,
      title: item.title,
      artist: item.podcastName,
      durationSec: item.durationSec,
      artworkUrl: item.artworkUrl,
      source: "ytmusic",
    }));
    onPlayTrack(asTrack, queue);
  };

  if (selectedPodcast) {
    const saved = isSaved(selectedPodcast);
    const episodes =
      episodeFormat === "video"
        ? podcastDetails?.videoEpisodes ?? []
        : podcastDetails?.audioEpisodes ?? [];
    const hasMore =
      episodeFormat === "video"
        ? Boolean(podcastDetails?.hasMoreVideo)
        : Boolean(podcastDetails?.hasMoreAudio);

    return (
      <div className="bp-music-detail">
        <MusicButton
          type="button"
          className="bp-music-detail__back"
          onClick={() => {
            setSelectedPodcast(null);
            setPodcastDetails(null);
            setDetailsPage(0);
          }}
        >
          <ArrowLeftIcon size={18} />
          <span>Voltar</span>
        </MusicButton>

        <div className="bp-music-podcast-hero">
          {selectedPodcast.artworkUrl && (
            <img src={selectedPodcast.artworkUrl} alt={selectedPodcast.name} />
          )}
          <div className="bp-music-podcast-hero__info">
            <h1>{selectedPodcast.name}</h1>
            <span>{selectedPodcast.author}</span>
            <div className="bp-music-podcast-hero__actions">
              <MusicButton
                type="button"
                className={`bp-music-pill ${saved ? "is-outline is-saved" : "is-white"}`}
                onClick={() => void toggleSavePodcast(selectedPodcast)}
              >
                <BookmarkSimpleIcon size={16} weight={saved ? "fill" : "regular"} />
                <span>{saved ? "Salvo" : "Salvar Podcast"}</span>
              </MusicButton>
            </div>
          </div>
        </div>

        <div className="bp-music-library-filters">
          <MusicButton
            type="button"
            className={episodeFormat === "video" ? "is-active" : ""}
            onClick={() => setEpisodeFormat("video")}
          >
            <VideoCameraIcon size={15} />
            <span>Vídeo ({podcastDetails?.videoEpisodes.length ?? 0})</span>
          </MusicButton>
          <MusicButton
            type="button"
            className={episodeFormat === "audio" ? "is-active" : ""}
            onClick={() => setEpisodeFormat("audio")}
          >
            <HeadphonesIcon size={15} />
            <span>Áudio ({podcastDetails?.audioEpisodes.length ?? 0})</span>
          </MusicButton>
        </div>

        {detailsLoading && episodes.length === 0 ? (
          <p className="bp-music-empty">Carregando episódios...</p>
        ) : episodes.length === 0 ? (
          <p className="bp-music-empty">
            Nenhum episódio em {episodeFormat === "video" ? "vídeo" : "áudio"} disponível.
          </p>
        ) : (
          <div className="bp-music-track-rows">
            {episodes.map((ep) => (
              <div key={ep.id} className="bp-music-track-row">
                <MusicButton
                  type="button"
                  className="bp-music-track-row__main"
                  onClick={() => playEpisode(ep, episodes)}
                >
                  <img src={ep.artworkUrl || selectedPodcast.artworkUrl} alt={ep.title} />
                  <div className="bp-music-track-row__info">
                    <strong>{ep.title}</strong>
                    <span>
                      {[fmtDate(ep.publishedAt), fmtDur(ep.durationSec)]
                        .filter(Boolean)
                        .join(" • ") || ep.podcastName}
                    </span>
                  </div>
                </MusicButton>
                {ep.format === "video" && ep.videoUrl && (
                  <MusicButton
                    type="button"
                    className="bp-music-track-row__action"
                    title="Expandir em Tela Cheia"
                    onClick={() =>
                      onOpenVideoFullscreen({
                        id: ep.id,
                        title: ep.title,
                        artist: ep.podcastName,
                        thumbnailUrl: ep.artworkUrl || selectedPodcast.artworkUrl,
                        url: ep.videoUrl!,
                      })
                    }
                  >
                    <ArrowsOutSimpleIcon size={17} />
                  </MusicButton>
                )}
              </div>
            ))}
          </div>
        )}

        {hasMore && (
          <div className="bp-music-load-more">
            <MusicButton
              type="button"
              className="bp-music-pill is-outline"
              disabled={detailsLoading}
              onClick={() => setDetailsPage((p) => p + 1)}
            >
              {detailsLoading ? "Carregando..." : "Carregar episódios mais antigos"}
            </MusicButton>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bp-music-podcasts">
      <div className="bp-music-library-filters">
        <MusicButton
          type="button"
          className={subTab === "discover" ? "is-active" : ""}
          onClick={() => setSubTab("discover")}
        >
          Descubra
        </MusicButton>
        <MusicButton
          type="button"
          className={subTab === "saved" ? "is-active" : ""}
          onClick={() => setSubTab("saved")}
        >
          Salvos ({savedPodcasts.length})
        </MusicButton>
      </div>

      {subTab === "saved" ? (
        savedPodcasts.length === 0 ? (
          <div className="bp-music-empty-cta">
            <p className="bp-music-empty">Você ainda não salvou nenhum podcast.</p>
            <MusicButton
              type="button"
              className="bp-music-pill is-white"
              onClick={() => setSubTab("discover")}
            >
              Explorar Podcasts
            </MusicButton>
          </div>
        ) : (
          <>
            {(loadingFeed || savedFeed.length > 0) && (
              <section className="bp-music-section">
                <div className="bp-music-section__header">
                  <h2>Novos episódios</h2>
                </div>
                {loadingFeed && savedFeed.length === 0 ? (
                  <p className="bp-music-empty">Atualizando novidades...</p>
                ) : (
                  <HorizontalFocusGroup
                    asChild
                    regionId="music-podcasts-new-episodes"
                    autoScrollMode="item"
                  >
                  <div className="bp-music-carousel bp-music-carousel--videos">
                    {savedFeed.map((ep) => (
                      <div key={ep.id} className="bp-music-yt-card-wrap bp-music-yt-card-wrap--video">
                        <MusicButton
                          type="button"
                          className="bp-music-yt-card bp-music-yt-card--video"
                          onClick={() => playEpisode(ep, savedFeed)}
                        >
                          <div className="bp-music-yt-card__art is-video">
                            <img src={ep.artworkUrl} alt={ep.title} />
                            <span className="bp-music-yt-card__play-badge">
                              <PlayIcon size={18} weight="fill" />
                            </span>
                          </div>
                          <strong>{ep.title}</strong>
                          <span>{ep.podcastName}</span>
                        </MusicButton>
                      </div>
                    ))}
                  </div>
                  </HorizontalFocusGroup>
                )}
              </section>
            )}

            <section className="bp-music-section">
              <div className="bp-music-section__header">
                <h2>Seus podcasts</h2>
              </div>
              <GridFocusGroup
                regionId="music-podcasts-saved-grid"
                autoScrollMode="row"
                className="bp-music-grid"
              >
                {savedPodcasts.map((pod) => (
                  <div key={pod.id} className="bp-music-yt-card-wrap">
                    <MusicButton
                      type="button"
                      className="bp-music-yt-card"
                      onClick={() => {
                        setDetailsPage(0);
                        setSelectedPodcast(pod);
                      }}
                    >
                      <div className="bp-music-yt-card__art">
                        <img src={pod.artworkUrl} alt={pod.name} />
                      </div>
                      <strong>{pod.name}</strong>
                      <span>{pod.author}</span>
                    </MusicButton>
                    <MusicButton
                      type="button"
                      className="bp-music-yt-card__quick-add"
                      title="Remover dos salvos"
                      onClick={() => void toggleSavePodcast(pod)}
                    >
                      <BookmarkSimpleIcon size={16} weight="fill" />
                    </MusicButton>
                  </div>
                ))}
              </GridFocusGroup>
            </section>
          </>
        )
      ) : loading && shelves.length === 0 ? (
        <p className="bp-music-empty">Carregando podcasts...</p>
      ) : (
        <div className="bp-music-novidades">
          {shelves.map((shelf) => (
            <section key={shelf.id} className="bp-music-section">
              <div className="bp-music-section__header">
                <h2>{shelf.title}</h2>
              </div>
              <HorizontalFocusGroup
                asChild
                regionId={`music-podcasts-shelf-${shelf.id}`}
                autoScrollMode="item"
              >
              <div className="bp-music-carousel">
                {shelf.podcasts.map((pod) => {
                  const saved = isSaved(pod);
                  return (
                    <div key={`${shelf.id}-${pod.id}`} className="bp-music-yt-card-wrap">
                      <MusicButton
                        type="button"
                        className="bp-music-yt-card"
                        onClick={() => {
                          setDetailsPage(0);
                          setSelectedPodcast(pod);
                        }}
                      >
                        <div className="bp-music-yt-card__art">
                          <img src={pod.artworkUrl} alt={pod.name} />
                        </div>
                        <strong>{pod.name}</strong>
                        <span>{pod.author}</span>
                      </MusicButton>
                      <MusicButton
                        type="button"
                        className="bp-music-yt-card__quick-add"
                        title={saved ? "Salvo" : "Salvar podcast"}
                        onClick={() => void toggleSavePodcast(pod)}
                      >
                        <BookmarkSimpleIcon
                          size={16}
                          weight={saved ? "fill" : "regular"}
                        />
                      </MusicButton>
                    </div>
                  );
                })}
              </div>
              </HorizontalFocusGroup>
            </section>
          ))}
          <div ref={sentinelRef} className="bp-music-infinite-sentinel">
            {loadingMore && <span>Carregando mais podcasts...</span>}
          </div>
        </div>
      )}
    </div>
  );
}
