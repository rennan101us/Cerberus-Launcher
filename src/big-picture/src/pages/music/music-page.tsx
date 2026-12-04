import { INITIAL_MUSIC_PLAYER_STATE } from "./music-player-state";
import { MusicTrackCard, MusicAlbumCard } from "./music-catalogue-cards";
import { MusicRecommendedArtists } from "./music-recommended-artists";
import { MusicPodcastsTab } from "./music-podcasts-tab";
import { BumperBadge } from "../../components/common/bumper-badge";
import { VerticalFocusGroup } from "../../components/common/vertical-focus-group";
import { HorizontalFocusGroup } from "../../components/common/horizontal-focus-group";
import { Tabs } from "../../components/common/tabs";
import { useVirtualKeyboardStore } from "../../stores";
import { FocusItem } from "../../components/common/focus-item";
import { useNavigationScreenActions } from "../../hooks/use-navigation-screen-actions.hook";
import { useNavigate } from "react-router-dom";
import { GridFocusGroup } from "../../components/common/grid-focus-group";
import { FocusRegionContext } from "../../components/context";
import { NavigationLayer } from "../../components/common/navigation-layer";
import { NavigationService } from "../../services";
import { MusicButton } from "./music-button";
import {
  MusicItemMenuProvider,
  MusicItemMenuTriggerButton,
} from "./music-item-context-menu";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowsLeftRightIcon,
  CaretDownIcon,
  ArrowsOutSimpleIcon,
  ListPlusIcon,
  MagnifyingGlassIcon,
  PlayIcon,
  PlusIcon,
  SignOutIcon,
  TrashIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import type {
  MusicArtistVideo,
  MusicControlAction,
  MusicLyricsResult,
  MusicMigrationProgress,
  MusicNovidadesCategory,
  MusicPlayerState,
  MusicPlaylist,
  MusicRadioShelf,
  MusicTrack,
  MusicUserLibrary,
} from "../../../../types/ipc/music.ipc.types";
import { MusicBottomBar } from "./music-bottom-bar";
import { MusicFocusLockContext } from "./music-button";
import {
  MusicDetailView,
  type MusicDetailTarget,
} from "./music-detail-view";
import { MusicHeroBanner } from "./music-hero-banner";
import { MusicMigrateModal } from "./music-migrate-modal";
import { extractYoutubeId, MusicNowPlaying } from "./music-now-playing";
import { MusicPlaylistPickerModal } from "./music-playlist-picker-modal";
import { MusicSearchResults } from "./music-search-results";
import { sortLibraryTracks, type LibraryTrackSortId } from "./music-library-sort";
import { musicUiCache } from "./music-ui-cache";
import "./music-page.scss";
import "./music-sonora-layout.scss";
import "./music-controller.scss";

type MainTabId = "library" | "radios" | "podcasts" | "novidades";
type LibraryFilterId = "continue" | "playlists" | "artists" | "albums" | "tracks";

const CONTINUE_PAGE_SIZE = 24;

const LIBRARY_TRACK_SORTS: Array<{ id: LibraryTrackSortId; label: string }> = [
  { id: "recent", label: "Recentemente adicionadas" },
  { id: "title", label: "Nome da música" },
  { id: "artist", label: "Artista" },
  { id: "album", label: "Álbum" },
];

const MAIN_TABS: Array<{ id: MainTabId; label: string }> = [
  { id: "library", label: "Biblioteca" },
  { id: "radios", label: "Rádio" },
  { id: "podcasts", label: "Podcasts" },
  { id: "novidades", label: "Novidades" },
];

const LIBRARY_FILTERS: Array<{ id: LibraryFilterId; label: string }> = [
  { id: "continue", label: "Continuar Ouvindo" },
  { id: "playlists", label: "Playlists" },
  { id: "artists", label: "Artistas" },
  { id: "albums", label: "Álbuns" },
  { id: "tracks", label: "Músicas" },
];

const musicContentEntry = {
  down: { type: "region", regionId: "music-content", preferRememberedFocus: false },
} as const;
const libraryContentEntry = {
  down: { type: "region", regionId: "music-library-content", preferRememberedFocus: false },
} as const;
const bottomBarOverrides = {
  up: { type: "region", regionId: "music-content", preferRememberedFocus: true },
  down: { type: "block" },
} as const;
const bottomBarTrappedOverrides = {
  up: { type: "block" },
  down: { type: "block" },
} as const;

const EMPTY_LIBRARY: MusicUserLibrary = {
  tracks: [],
  albums: [],
  artists: [],
  playlists: [],
  recentlyPlayed: [],
};

function getPlaylistMosaicCovers(pl: MusicPlaylist): string[] {
  const unique: string[] = [];
  for (const t of pl.tracks ?? []) {
    if (t.artworkUrl && !unique.includes(t.artworkUrl)) {
      unique.push(t.artworkUrl);
    }
    if (unique.length >= 4) break;
  }
  return unique;
}

export default function MusicPage() {
  const navigate = useNavigate();
  const [playerState, setPlayerState] = useState<MusicPlayerState>(INITIAL_MUSIC_PLAYER_STATE);
  const [activeTab, setActiveTab] = useState<MainTabId>("library");
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilterId>("continue");
  const [sortOpen, setSortOpen] = useState(false);
  const [tracksSort, setTracksSort] = useState<LibraryTrackSortId>("recent");
  const [continueVisibleCount, setContinueVisibleCount] = useState(CONTINUE_PAGE_SIZE);
  const continueSentinelRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MusicTrack[] | null>(null);
  const [searchPreviewOpen, setSearchPreviewOpen] = useState(false);
  const [searchPreviewTracks, setSearchPreviewTracks] = useState<MusicTrack[]>([]);
  const [novidades, setNovidades] = useState<MusicNovidadesCategory[]>(
    () => musicUiCache.novidades ?? []
  );
  const [novidadesPage, setNovidadesPage] = useState(
    () => musicUiCache.novidadesPage
  );
  const [radioShelves, setRadioShelves] = useState<MusicRadioShelf[]>(
    () => musicUiCache.radioShelves ?? []
  );
  const [radioPage, setRadioPage] = useState(() => musicUiCache.radioPage);
  const [loadingMore, setLoadingMore] = useState(false);
  const [library, setLibrary] = useState<MusicUserLibrary>(
    () => musicUiCache.library ?? EMPTY_LIBRARY
  );
  const [loading, setLoading] = useState(false);

  const [videoOnly, setVideoOnly] = useState(false);
  const [inlineVideoTitle, setInlineVideoTitle] = useState("");
  const updateVideoLayout = useCallback((active: boolean, title?: string) => {
    setVideoOnly(active);
    setInlineVideoTitle(active ? title ?? "" : "");
  }, []);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenVideoMode, setFullscreenVideoMode] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [qualityOpen, setQualityOpen] = useState(false);
  const pipOnLeave = useRef<{ id: string; title: string; seconds: number } | null>(null);
  useEffect(() => {
    const id = extractYoutubeId(playerState.track?.id);
    pipOnLeave.current = isFullscreen && videoOnly && id && playerState.track
      ? {
          id,
          title: inlineVideoTitle || playerState.track.title,
          seconds: playerState.currentTimeSec,
        }
      : null;
  }, [isFullscreen, videoOnly, inlineVideoTitle, playerState.track, playerState.currentTimeSec]);

  useEffect(() => () => {
    const video = pipOnLeave.current;
    if (!video) return;
    void window.electron.musicCloseInlineVideo()
      .then(() => window.electron.musicControl("pause"))
      .then(() => window.electron.openPipVideo(video.id, video.title, video.seconds))
      .catch(console.error);
  }, []);

  useEffect(() => {
    setQualityOpen(false);
  }, [isFullscreen, videoOnly, playerState.track?.id]);
  const feedSentinelRef = useRef<HTMLDivElement | null>(null);
  const [lyrics, setLyrics] = useState<MusicLyricsResult | null>(null);
  const [, setPlaybackError] = useState<string | null>(null);
  const [lyricsError, setLyricsError] = useState(false);
  const [lyricsRefresh, setLyricsRefresh] = useState(0);
  const [motionArtworkUrl, setMotionArtworkUrl] = useState<string | null>(null);
  const [migrateOpen, setMigrateOpen] = useState(false);
  const [migrationProgress, setMigrationProgress] =
    useState<MusicMigrationProgress | null>(null);

  const [detailStack, setDetailStack] = useState<MusicDetailTarget[]>([]);
  const detailTarget =
    detailStack.length > 0 ? detailStack[detailStack.length - 1] : null;
  const pushDetail = useCallback((next: MusicDetailTarget) => {
    setDetailStack((prev) => [...prev, next]);
  }, []);
  const popDetail = useCallback(() => {
    setDetailStack((prev) => prev.slice(0, -1));
  }, []);
  const clearDetails = useCallback(() => {
    setDetailStack([]);
  }, []);

  const [playerBarActive, setPlayerBarActive] = useState(false);
  const previousFocusIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (isFullscreen) {
      setPlayerBarActive(false);
    }
  }, [isFullscreen]);

  useEffect(() => {
    const onTogglePlayerBar = () => {
      const navigation = NavigationService.getInstance();
      if (isFullscreen) {
        if (!navigation.setFocus("music-page-play-toggle")) {
          navigation.setFocus("music-page-volume");
        }
        return;
      }

      setPlayerBarActive((prev) => {
        if (!prev) {
          previousFocusIdRef.current = navigation.getCurrentFocusId();
          requestAnimationFrame(() => {
            if (!navigation.setFocus("music-page-play-toggle")) {
              navigation.setFocus("music-page-volume");
            }
          });
          return true;
        }

        setQueueOpen(false);
        setQualityOpen(false);
        requestAnimationFrame(() => {
          const prevId = previousFocusIdRef.current;
          if (!prevId || !navigation.setFocus(prevId)) {
            navigation.setFocusRegion("music-content", "up", {
              preferRememberedFocus: true,
            });
          }
        });
        return false;
      });
    };

    window.addEventListener("bp:music-player-bar-toggle", onTogglePlayerBar);
    return () => {
      window.removeEventListener(
        "bp:music-player-bar-toggle",
        onTogglePlayerBar
      );
    };
  }, [isFullscreen]);

  useEffect(() => {
    if (!detailTarget || isFullscreen) return;
    const raf = requestAnimationFrame(() => {
      NavigationService.getInstance().setFocusRegion("music-content", "down", {
        preferRememberedFocus: false,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [detailTarget, isFullscreen]);
  const [pickerState, setPickerState] = useState<{
    open: boolean;
    tracks: MusicTrack[];
    title?: string;
  }>({ open: false, tracks: [] });

  const refreshLibrary = useCallback(async () => {
    const lib = await window.electron.musicGetUserLibrary().catch(() => EMPTY_LIBRARY);
    musicUiCache.library = lib;
    setLibrary(lib);
    setDetailStack((prev) =>
      prev.map((item) => {
        if (item.kind === "playlist") {
          const updated = lib.playlists.find((p) => p.id === item.playlist.id);
          return updated ? { kind: "playlist", playlist: updated } : item;
        }
        return item;
      })
    );
  }, []);

  // Hide native Soundwave miniplayer while on Music page; show it when leaving
  useEffect(() => {
    void window.electron.musicSetMiniPlayerVisible(false);
    return () => {
      void window.electron.musicSetMiniPlayerVisible(true);
    };
  }, []);

  // Hydrate player state & subscribe to updates
  useEffect(() => {
    void window.electron.musicGetState().then(setPlayerState).catch(() => {});
    void refreshLibrary();
    const unsubState = window.electron.onMusicStateChanged(setPlayerState);
    const unsubMig = window.electron.onMusicMigrationProgress((prog) => {
      setMigrationProgress(prog);
      if (prog.status === "completed" || prog.status === "partial") {
        musicUiCache.recommendedArtists = null;
        void refreshLibrary();
      }
    });
    const unsubPipLyrics = window.electron.onMusicOpenVideoFullscreen?.(
      ({ id, title }) => {
        if (!id) return;
        const asTrack: MusicTrack = {
          id,
          title: title || "Vídeo",
          artist: "",
          durationSec: 0,
          artworkUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          source: "ytmusic",
        };
        setFullscreenVideoMode(true);
        setIsFullscreen(true);
        void window.electron.musicPlayTrack(asTrack, [asTrack]);
      }
    );
    return () => {
      unsubState();
      unsubMig();
      unsubPipLyrics?.();
    };
  }, [refreshLibrary]);

  // Load tab data (page 0) only if not already cached in session
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (activeTab === "novidades") {
        if (musicUiCache.novidades) {
          setNovidades(musicUiCache.novidades);
          setNovidadesPage(musicUiCache.novidadesPage);
          return;
        }
        setLoading(true);
        try {
          setNovidadesPage(0);
          const cats = await window.electron.musicGetNovidades(0);
          if (active) {
            musicUiCache.novidades = cats;
            musicUiCache.novidadesPage = 0;
            setNovidades(cats);
          }
        } catch {
          // keep clean UI without error banners
        } finally {
          if (active) setLoading(false);
        }
      } else if (activeTab === "radios") {
        if (musicUiCache.radioShelves) {
          setRadioShelves(musicUiCache.radioShelves);
          setRadioPage(musicUiCache.radioPage);
          return;
        }
        setLoading(true);
        try {
          setRadioPage(0);
          const shelves = await window.electron.musicGetRadioShelves(0);
          if (active) {
            musicUiCache.radioShelves = shelves;
            musicUiCache.radioPage = 0;
            setRadioShelves(shelves);
          }
        } catch {
          // keep clean UI without error banners
        } finally {
          if (active) setLoading(false);
        }
      } else if (activeTab === "library") {
        if (!musicUiCache.library) {
          setLoading(true);
          try {
            await refreshLibrary();
          } finally {
            if (active) setLoading(false);
          }
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [activeTab, refreshLibrary]);

  const [radioExhausted, setRadioExhausted] = useState(false);
  const feedRequest = useRef(false);
  const loadMoreFeed = useCallback(async () => {
    if (loading || feedRequest.current) return;
    if (activeTab !== "novidades" && activeTab !== "radios") return;
    if (activeTab === "novidades" ? novidadesPage >= 22 : radioExhausted) return;

    feedRequest.current = true;
    setLoadingMore(true);
    try {
      if (activeTab === "novidades") {
        for (let page = novidadesPage + 1; page <= 22; page++) {
          const more = await window.electron.musicGetNovidades(page);
          const unseen = more.filter((entry) => !novidades.some((old) => old.id === entry.id));
          musicUiCache.novidadesPage = page;
          setNovidadesPage(page);
          if (!unseen.length) continue;
          musicUiCache.novidades = [...novidades, ...unseen];
          setNovidades(musicUiCache.novidades);
          break;
        }
      } else {
        const page = radioPage + 1;
        const more = await window.electron.musicGetRadioShelves(page);
        if (!more.length) {
          setRadioExhausted(true);
          return;
        }
        const unseen = more.filter((entry) => !radioShelves.some((old) => old.id === entry.id));
        musicUiCache.radioShelves = [...radioShelves, ...unseen];
        musicUiCache.radioPage = page;
        setRadioShelves(musicUiCache.radioShelves);
        setRadioPage(page);
      }
    } catch (error) {
      console.warn("Falha ao carregar mais categorias de música", error);
    } finally {
      feedRequest.current = false;
      setLoadingMore(false);
    }
  }, [activeTab, loading, novidades, novidadesPage, radioExhausted, radioPage, radioShelves]);

  useEffect(() => {
    const sentinel = feedSentinelRef.current;
    if (isFullscreen || detailTarget || searchResults || !sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void loadMoreFeed();
      },
      { rootMargin: "360px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeTab, isFullscreen, detailTarget, searchResults, loadMoreFeed]);

  // Fetch lyrics & motion artwork when track changes
  useEffect(() => {
    const track = playerState.track;
    if (!track) {
      setLyrics(null);
      setMotionArtworkUrl(null);
      return;
    }
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    setLyrics(null);
    setLyricsError(false);
    const loadLyrics = async (attempt = 0) => {
      try {
        const res = await window.electron.musicGetLyrics(track);
        if (!active) return;
        if (res.lines.length || attempt >= 2) setLyrics(res);
        else retry = setTimeout(() => void loadLyrics(attempt + 1), 2000);
      } catch {
        if (active && attempt < 2)
          retry = setTimeout(() => void loadLyrics(attempt + 1), 2000);
        else if (active) setLyricsError(true);
      }
    };
    void loadLyrics();
    void window.electron
      .musicGetMotionArtwork(track)
      .then((url) => {
        if (active) setMotionArtworkUrl(url || null);
      })
      .catch(() => {});
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [playerState.track?.id, isFullscreen, lyricsRefresh]);

  // LB / RB keyboard/gamepad tab switching
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || migrateOpen || pickerState.open) return;
      if (e.key === "Escape") {
        if (isFullscreen) {
          setIsFullscreen(false);
        } else if (detailTarget) {
          popDetail();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen, detailTarget, migrateOpen, pickerState.open]);

  // Debounced live artist & track preview while typing in searchbar
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchPreviewTracks([]);
      setSearchPreviewOpen(false);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void window.electron
        .musicSearch(q)
        .then((res) => {
          if (active) {
            setSearchPreviewTracks(res.slice(0, 8));
            setSearchPreviewOpen(res.length > 0);
          }
        })
        .catch(() => {});
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const previewArtists = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; name: string; artworkUrl: string }> = [];
    for (const t of searchPreviewTracks) {
      const name = t.artist?.trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      list.push({
        id: `artist-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        name,
        artworkUrl: t.artworkUrl,
      });
      if (list.length >= 4) break;
    }
    return list;
  }, [searchPreviewTracks]);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    setSearchPreviewOpen(false);
    if (!q) {
      setSearchResults(null);
      return;
    }
    setLoading(true);
    clearDetails();
    try {
      const res =
        activeTab === "podcasts"
          ? await window.electron.musicSearchPodcasts(q)
          : await window.electron.musicSearch(q);
      setSearchResults(res);
    } catch {
      setSearchResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handlePlayTrack = (track: MusicTrack, queue?: MusicTrack[]) => {
    setPlaybackError(null);
    void window.electron.musicPlayTrack(track, queue).catch(() => {});
  };

  const handleControl = (action: MusicControlAction) => {
    setPlaybackError(null);
    void window.electron.musicControl(action).catch(() => {});
  };

  const handleOpenGoogleLogin = async () => {
    const res = await window.electron.musicOpenGoogleLogin();
    setPlayerState((prev) => ({ ...prev, isSignedIn: res.isSignedIn }));
    if (res.isSignedIn) {
      void refreshLibrary();
    }
  };

  const handleSignOut = async () => {
    await window.electron.musicSignOut();
    setPlayerState((prev) => ({ ...prev, isSignedIn: false }));
    void refreshLibrary();
  };

  const openPlaylistPicker = (tracks: MusicTrack[], title?: string) => {
    setPickerState({ open: true, tracks, title });
  };

  const openTrackArtist = (track: MusicTrack) => {
    setIsFullscreen(false);
    pushDetail({ kind: "artist", artist: {
      id: track.artistId || `artist-${track.artist}`, name: track.artist, artworkUrl: track.artworkUrl,
    } });
  };
  const openTrackAlbum = (track: MusicTrack) => {
    if (!track.album) return;
    setIsFullscreen(false);
    pushDetail({ kind: "album", album: {
      id: track.albumId || `album-${track.artist}-${track.album}`, title: track.album,
      artist: track.artist, artworkUrl: track.artworkUrl,
    } });
  };

  const openVideoInPip = (vid: MusicArtistVideo) => {
    const ytId =
      vid.id && /^[a-zA-Z0-9_-]{11}$/.test(vid.id)
        ? vid.id
        : vid.url.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1];
    if (ytId) {
      void window.electron.openPipVideo(ytId, vid.title);
    }
  };

  const openVideoFullscreen = (vid: MusicArtistVideo) => {
    const ytId =
      vid.id && /^[a-zA-Z0-9_-]{11}$/.test(vid.id)
        ? vid.id
        : vid.url.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1] || vid.id;
    const asTrack: MusicTrack = {
      id: ytId,
      title: vid.title,
      artist: vid.artist,
      durationSec: 0,
      artworkUrl: vid.thumbnailUrl,
      source: "ytmusic",
    };
    setFullscreenVideoMode(true);
    setIsFullscreen(true);
    void handlePlayTrack(asTrack, [asTrack]);
  };

  const handleMusicBack = useCallback(() => {
    if (migrateOpen) setMigrateOpen(false);
    else if (pickerState.open) setPickerState({ open: false, tracks: [] });
    else if (searchPreviewOpen) setSearchPreviewOpen(false);
    else if (sortOpen) setSortOpen(false);
    else if (qualityOpen) setQualityOpen(false);
    else if (queueOpen) setQueueOpen(false);
    else if (isFullscreen) setIsFullscreen(false);
    else if (detailTarget) popDetail();
    else if (searchResults) setSearchResults(null);
    else navigate(-1);
  }, [
    detailTarget,
    isFullscreen,
    migrateOpen,
    navigate,
    pickerState.open,
    popDetail,
    qualityOpen,
    queueOpen,
    searchPreviewOpen,
    searchResults,
    sortOpen,
  ]);

  useEffect(() => {
    const onHeaderBack = (event: Event) => {
      event.preventDefault();
      handleMusicBack();
    };
    window.addEventListener("cerberus:music-back", onHeaderBack);
    return () => window.removeEventListener("cerberus:music-back", onHeaderBack);
  }, [handleMusicBack]);

  useEffect(() => {
    const applyNav = (detail?: { tab?: MainTabId; filter?: LibraryFilterId }) => {
      if (!detail) return;
      if (detail.tab) setActiveTab(detail.tab);
      if (detail.filter) setLibraryFilter(detail.filter);
    };
    const pending = (window as unknown as { __cerberusPendingMusicNav?: { tab?: MainTabId; filter?: LibraryFilterId } }).__cerberusPendingMusicNav;
    if (pending) {
      applyNav(pending);
      delete (window as unknown as { __cerberusPendingMusicNav?: unknown }).__cerberusPendingMusicNav;
    }
    const onMusicNav = (event: Event) => {
      applyNav((event as CustomEvent<{ tab?: MainTabId; filter?: LibraryFilterId }>).detail);
    };
    window.addEventListener("cerberus:music-navigate", onMusicNav);
    return () => window.removeEventListener("cerberus:music-navigate", onMusicNav);
  }, []);

  useNavigationScreenActions({ press: { b: handleMusicBack } });

  const savedTrackIds = useMemo(
    () => new Set(library.tracks.map((t) => t.id)),
    [library.tracks]
  );

  const sortedArtists = useMemo(
    () =>
      [...library.artists].sort((a, b) =>
        a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })
      ),
    [library.artists]
  );

  const sortedLibraryTracks = useMemo(
    () => sortLibraryTracks(library.tracks, tracksSort),
    [library.tracks, tracksSort]
  );

  useEffect(() => {
    setContinueVisibleCount(CONTINUE_PAGE_SIZE);
  }, [libraryFilter, activeTab]);

  useEffect(() => {
    if (
      activeTab !== "library" ||
      libraryFilter !== "continue" ||
      detailTarget ||
      searchResults ||
      isFullscreen
    ) {
      return;
    }
    const total = library.recentlyPlayed.length;
    if (continueVisibleCount >= total) return;
    const el = continueSentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setContinueVisibleCount((prev) =>
            Math.min(total, prev + CONTINUE_PAGE_SIZE)
          );
        }
      },
      { rootMargin: "240px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    activeTab,
    continueVisibleCount,
    detailTarget,
    isFullscreen,
    library.recentlyPlayed.length,
    libraryFilter,
    searchResults,
  ]);

  const itemMenuHandlers = useMemo(
    () => ({
      savedArtists: library.artists,
      savedAlbums: library.albums,
      savedTracks: library.tracks,
      onAddToPlaylist: (track) => openPlaylistPicker([track]),
      onSaveArtist: async (artist) => {
        await window.electron.musicSaveArtist(artist);
        await refreshLibrary();
      },
      onRemoveArtist: async (artistId: string) => {
        await window.electron.musicRemoveArtist(artistId);
        await refreshLibrary();
      },
      onSaveAlbum: async (album) => {
        await window.electron.musicSaveAlbum(album);
        await refreshLibrary();
      },
      onRemoveAlbum: async (albumId: string) => {
        await window.electron.musicRemoveAlbum(albumId);
        await refreshLibrary();
      },
      onRemoveTrack: async (trackId: string) => {
        await window.electron.musicRemoveTrack(trackId);
        await refreshLibrary();
      },
      onRemoveRecentlyPlayed: async (trackId: string) => {
        await window.electron.musicRemoveRecentlyPlayed(trackId);
        await refreshLibrary();
      },
      onRemoveTrackFromPlaylist: async (playlistId: string, trackId: string) => {
        await window.electron.musicRemoveTrackFromPlaylist(playlistId, trackId);
        await refreshLibrary();
      },
      onDeletePlaylist: async (playlistId: string) => {
        await window.electron.musicDeleteLocalPlaylist(playlistId);
        await refreshLibrary();
        if (detailTarget?.kind === "playlist" && detailTarget.playlist.id === playlistId) {
          popDetail();
        }
      },
    }),
    [library.artists, library.albums, library.tracks, refreshLibrary, detailTarget, popDetail]
  );

  return (
    <MusicItemMenuProvider handlers={itemMenuHandlers}>
    <GridFocusGroup
      className="bp-music-page"
      regionId="bp-music-page"
      autoScrollMode="row"
    >
      {playerState.track?.artworkUrl && !isFullscreen && (
        <div
          className="bp-music-ambient-glow"
          style={{ backgroundImage: `url(${playerState.track.artworkUrl})` }}
          aria-hidden="true"
        />
      )}
      {isFullscreen && playerState.track ? (
        <MusicNowPlaying
          onOpenArtist={openTrackArtist}
          onOpenAlbum={openTrackAlbum}
          state={playerState}
          lyrics={lyrics}
          lyricsError={lyricsError}
          onVideoLayout={updateVideoLayout}
          onRetryLyrics={() => setLyricsRefresh((value) => value + 1)}
          motionArtworkUrl={motionArtworkUrl}
          onSeek={(sec) => void window.electron.musicSeek(sec)}
          initialVideoMode={fullscreenVideoMode}
          suspendVideo={queueOpen || migrateOpen || pickerState.open}
        />
      ) : (
        <div className="bp-music-body">
          {/* Main Content Area */}
          <div className="bp-music-scroll">
            {!detailTarget && (
              <section className="bp-music-hero">
                <MusicHeroBanner />
                <div className="bp-music-hero__controls">
                  <VerticalFocusGroup className="bp-music-search-wrap" regionId="music-search-region">
                    <div className="bp-music-search">
                      <MagnifyingGlassIcon size={18} />
                      <FocusItem
                        id="music-search-input"
                        actions={{ primary: () => {
                          const input = document.getElementById("music-search-input");
                          if (input) useVirtualKeyboardStore.getState().openKeyboard?.(input);
                        } }}
                        asChild
                      >
                        <input
                          data-virtual-keyboard-manual
                          className="bp-music-search__input"
                          type="search"
                          value={searchQuery}
                          onFocus={() => {
                            if (searchPreviewTracks.length > 0) setSearchPreviewOpen(true);
                          }}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            if (!e.target.value.trim()) setSearchResults(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleSearch();
                            if (e.key === "Escape") setSearchPreviewOpen(false);
                          }}
                          placeholder={
                            activeTab === "podcasts"
                              ? "Pesquisar podcasts..."
                              : "Pesquise músicas, álbuns, artistas e podcasts"
                          }
                        />
                      </FocusItem>
                    </div>

                    {searchPreviewOpen &&
                      (previewArtists.length > 0 || searchPreviewTracks.length > 0) && (
                        <div className="bp-music-search-preview">
                          {previewArtists.length > 0 && (
                            <div className="bp-music-search-preview__group">
                              <span className="bp-music-search-preview__label">
                                Artistas
                              </span>
                              {previewArtists.map((art) => (
                                <MusicButton
                                  key={art.id}
                                  focusId={`music-search-artist-${art.id}`}
                                  type="button"
                                  className="bp-music-search-preview__item"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    setSearchPreviewOpen(false);
                                    setSearchResults(null);
                                    pushDetail({ kind: "artist", artist: art });
                                  }}
                                >
                                  <img
                                    src={art.artworkUrl}
                                    alt={art.name}
                                  />
                                  <div className="bp-music-search-preview__meta">
                                    <strong>{art.name}</strong>
                                    <span>Artista</span>
                                  </div>
                                </MusicButton>
                              ))}
                            </div>
                          )}

                          {searchPreviewTracks.length > 0 && (
                            <div className="bp-music-search-preview__group">
                              <span className="bp-music-search-preview__label">
                                Músicas
                              </span>
                              {searchPreviewTracks.slice(0, 3).map((track) => (
                                <MusicButton
                                  key={track.id}
                                  focusId={`music-search-track-${track.id}`}
                                  type="button"
                                  className="bp-music-search-preview__item"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    setSearchPreviewOpen(false);
                                    handlePlayTrack(track, searchPreviewTracks);
                                  }}
                                >
                                  <img src={track.artworkUrl} alt={track.title} />
                                  <div className="bp-music-search-preview__meta">
                                    <strong>{track.title}</strong>
                                    <span>{track.artist}</span>
                                  </div>
                                </MusicButton>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                  </VerticalFocusGroup>

                  {/* Centered Underline Tabs (LB / RB) + Right-aligned Actions */}
                  <div className="bp-music-hero__tabs-row">
                    <div className="bp-music-hero__tabs-spacer" />
                    <div className="bp-music-tabs-bar">
                      <BumperBadge label="LB" />
                      <Tabs
                        className="bp-music-tabs"
                        ariaLabel="Abas de Música"
                        globalBumperNavigation={true}
                        navigationOverrides={musicContentEntry}
                        items={MAIN_TABS.map((tab) => ({ value: tab.id, label: tab.label }))}
                        value={activeTab}
                        onValueChange={(tab) => {
                          setActiveTab(tab);
                          clearDetails();
                          setSearchResults(null);
                        }}
                      />
                      <BumperBadge label="RB" />
                    </div>
                    <div className="bp-music-hero__actions">
                      <MusicButton
                        type="button"
                        className="bp-music-action-btn"
                        onClick={() => setMigrateOpen(true)}
                        title="Migrar do Spotify ou Apple Music"
                      >
                        <ArrowsLeftRightIcon size={17} />
                        <span>Migrar</span>
                      </MusicButton>
                      {playerState.isSignedIn ? (
                        <MusicButton
                          type="button"
                          className="bp-music-action-btn is-connected"
                          onClick={() => void handleSignOut()}
                          title="Conta YouTube conectada (também ativa no PiP). Clique para sair."
                        >
                          <SignOutIcon size={17} />
                          <span>YouTube Conectado</span>
                        </MusicButton>
                      ) : (
                        <MusicButton
                          type="button"
                          className="bp-music-action-btn"
                          onClick={() => void handleOpenGoogleLogin()}
                          title="Conectar conta Google / YouTube Music (também conecta no PiP)"
                        >
                          <UserCircleIcon size={18} />
                          <span>Conectar YouTube</span>
                        </MusicButton>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}
            <GridFocusGroup
              regionId="music-content"
              autoScrollMode="row"
            >
            {detailTarget ? (
              <MusicDetailView
                target={detailTarget}
                savedArtists={library.artists}
                savedAlbums={library.albums}
                onBack={popDetail}
                onPlayTrack={handlePlayTrack}
                onOpenVideoFullscreen={openVideoFullscreen}
                onOpenArtist={(artist) => pushDetail({ kind: "artist", artist })}
                onOpenAlbum={(album) => pushDetail({ kind: "album", album })}
                onOpenPlaylistPicker={openPlaylistPicker}
                onSaveArtist={async (artist) => {
                  await window.electron.musicSaveArtist(artist);
                  await refreshLibrary();
                }}
                onRemoveArtist={async (artistId) => {
                  await window.electron.musicRemoveArtist(artistId);
                  await refreshLibrary();
                }}
                onSaveAlbum={async (album) => {
                  await window.electron.musicSaveAlbum(album);
                  await refreshLibrary();
                }}
                onRemoveAlbum={async (albumId) => {
                  await window.electron.musicRemoveAlbum(albumId);
                  await refreshLibrary();
                }}
                onRemoveTrackFromPlaylist={async (playlistId, trackId) => {
                  await window.electron.musicRemoveTrackFromPlaylist(
                    playlistId,
                    trackId
                  );
                  await refreshLibrary();
                }}
                onReorderPlaylist={async (playlistId, orderedIds) => {
                  await window.electron.musicReorderPlaylist(
                    playlistId,
                    orderedIds
                  );
                  await refreshLibrary();
                }}
                onRenamePlaylist={async (playlistId, newTitle) => {
                  await window.electron.musicRenamePlaylist(playlistId, newTitle);
                  await refreshLibrary();
                }}
                onDeletePlaylist={async (playlistId) => {
                  await window.electron.musicDeleteLocalPlaylist(playlistId);
                  await refreshLibrary();
                }}
              />
            ) : searchResults ? (
              <MusicSearchResults
                query={searchQuery}
                results={searchResults}
                savedTrackIds={savedTrackIds}
                activeTrackId={playerState.track?.id}
                onClear={() => {
                  setSearchQuery("");
                  setSearchResults(null);
                }}
                onPlayTrack={handlePlayTrack}
                onOpenArtist={(artist) => pushDetail({ kind: "artist", artist })}
                onToggleSaveTrack={async (track, saved) => {
                  if (saved) {
                    await window.electron.musicRemoveTrack(track.id);
                  } else {
                    await window.electron.musicSaveTrack(track);
                  }
                  await refreshLibrary();
                }}
                onAddToPlaylist={(track) => openPlaylistPicker([track])}
              />
            ) : activeTab === "novidades" ? (
              <div className="bp-music-novidades">
                {loading && novidades.length === 0 ? (
                  [0, 1].map((row) => (
                    <section key={`sk-nov-${row}`} className="bp-music-section">
                      <div className="bp-music-skeleton-title" />
                      <div className="bp-music-carousel">
                        {[0, 1, 2, 3, 4, 5].map((col) => (
                          <div key={col} className="bp-music-skeleton-card">
                            <div className="bp-music-skeleton-card__art" />
                            <div className="bp-music-skeleton-card__line" />
                            <div className="bp-music-skeleton-card__line is-short" />
                          </div>
                        ))}
                      </div>
                    </section>
                  ))
                ) : (
                  <>
                    {novidades.map((cat) => (
                      <section key={cat.id} className="bp-music-section">
                        <div className="bp-music-section__header">
                          <h2>{cat.title}</h2>
                        </div>
                        <HorizontalFocusGroup
                          asChild
                          regionId={`music-novidades-${cat.id}`}
                          autoScrollMode="item"
                        >
                        <div
                          className={`bp-music-carousel ${cat.kind === "videos" ? "bp-music-carousel--videos" : ""}`}
                        >
                          {cat.kind === "albums" && cat.albums
                            ? cat.albums.map((album) => (
                                <MusicAlbumCard
                                  key={album.id}
                                  album={album}
                                  onOpen={(value) =>
                                    pushDetail({ kind: "album", album: value })
                                  }
                                  onOpenArtist={openTrackArtist}
                                />
                              ))
                            : cat.kind === "videos" && cat.videos
                              ? cat.videos.map((vid) => (
                                  <div
                                    key={vid.id}
                                    className="bp-music-yt-card-wrap bp-music-yt-card-wrap--video"
                                  >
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
                                    <MusicButton
                                      type="button"
                                      className="bp-music-yt-card__quick-add"
                                      title="Expandir com letras"
                                      onClick={() => openVideoFullscreen(vid)}
                                    >
                                      <ArrowsOutSimpleIcon size={15} />
                                    </MusicButton>
                                  </div>
                                ))
                              : (cat.tracks ?? []).map((track) => (
                                  <MusicTrackCard
                                    key={track.id}
                                    track={track}
                                    queue={cat.tracks ?? [track]}
                                    onPlay={handlePlayTrack}
                                    onAdd={(value) => openPlaylistPicker([value])}
                                    onOpenArtist={openTrackArtist}
                                    onOpenAlbum={openTrackAlbum}
                                  />
                                ))}
                        </div>
                        </HorizontalFocusGroup>
                      </section>
                    ))}
                    <div ref={feedSentinelRef} className="bp-music-infinite-sentinel">
                      {loadingMore && <span>Carregando mais novidades...</span>}
                    </div>
                  </>
                )}
              </div>
            ) : activeTab === "radios" ? (
              <div className="bp-music-novidades">
                {loading && radioShelves.length === 0 ? (
                  [0, 1].map((row) => (
                    <section key={`sk-rad-${row}`} className="bp-music-section">
                      <div className="bp-music-skeleton-title" />
                      <div className="bp-music-carousel">
                        {[0, 1, 2, 3, 4, 5].map((col) => (
                          <div key={col} className="bp-music-skeleton-card">
                            <div className="bp-music-skeleton-card__art" />
                            <div className="bp-music-skeleton-card__line" />
                            <div className="bp-music-skeleton-card__line is-short" />
                          </div>
                        ))}
                      </div>
                    </section>
                  ))
                ) : (
                  <>
                    {radioShelves.filter((shelf) => shelf.tracks.length > 0).map((shelf) => (
                      <section key={shelf.id} className="bp-music-section">
                        <div className="bp-music-section__header">
                          <h2>{shelf.title}</h2>
                        </div>
                        <HorizontalFocusGroup
                          asChild
                          regionId={`music-radio-${shelf.id}`}
                          autoScrollMode="item"
                        >
                        <div className="bp-music-carousel">
                          {shelf.tracks.map((track) => (
                            <MusicTrackCard
                              key={`${shelf.id}-${track.id}`}
                              track={track}
                              queue={shelf.tracks}
                              onPlay={handlePlayTrack}
                              onAdd={(value) => openPlaylistPicker([value])}
                              onOpenArtist={openTrackArtist}
                              onOpenAlbum={openTrackAlbum}
                            />
                          ))}
                        </div>
                        </HorizontalFocusGroup>
                      </section>
                    ))}
                    <div ref={feedSentinelRef} className="bp-music-infinite-sentinel">
                      {loadingMore && <span>Carregando mais mixes...</span>}
                    </div>
                  </>
                )}
              </div>
            ) : activeTab === "podcasts" ? (
              <MusicPodcastsTab
                searchQuery={searchQuery}
                onPlayTrack={handlePlayTrack}
                onOpenVideoFullscreen={openVideoFullscreen}
              />
            ) : (
              /* Biblioteca Unificada */
              <section className="bp-music-section">
                <Tabs
                  className="bp-music-library-filters"
                  regionId="music-library-tabs"
                  ariaLabel="Subabas da biblioteca"
                  items={LIBRARY_FILTERS.map((filter) => ({
                    id: `music-library-tab-${filter.id}`,
                    value: filter.id,
                    label: filter.label,
                    navigationOverrides:
                      filter.id === "tracks"
                        ? {
                            right: {
                              type: "item",
                              itemId: libraryFilter === "playlists"
                                ? "music-library-new-playlist"
                                : "music-library-sort",
                            },
                          }
                        : undefined,
                  }))}
                  value={libraryFilter}
                  selectOnFocus={false}
                  globalBumperNavigation={false}
                  onValueChange={setLibraryFilter}
                  navigationOverrides={libraryContentEntry}
                  afterTabs={
                    <>
                      {libraryFilter === "playlists" && (
                        <MusicButton
                          type="button"
                          focusId="music-library-new-playlist"
                          className="bp-music-library-filters__new"
                          onClick={async () => {
                            const name = `Minha Playlist ${library.playlists.length + 1}`;
                            const created = await window.electron.musicCreatePlaylist(name, []);
                            await refreshLibrary();
                            pushDetail({ kind: "playlist", playlist: created });
                          }}
                        >
                          <PlusIcon size={15} />
                          <span>Nova Playlist</span>
                        </MusicButton>
                      )}
                      {libraryFilter === "tracks" && (
                        <MusicButton
                          focusId="music-library-sort"
                          type="button"
                          aria-haspopup="dialog"
                          aria-expanded={sortOpen}
                          onClick={() => setSortOpen((open) => !open)}
                        >
                          Ordenar <CaretDownIcon size={14} />
                        </MusicButton>
                      )}
                    </>
                  }
                />
                {libraryFilter === "tracks" && sortOpen && (
                  <FocusRegionContext.Provider value={null}>
                    <NavigationLayer
                      layerId="music-library-sort-menu"
                      initialFocusId={`music-library-sort-${tracksSort}`}
                    >
                      <VerticalFocusGroup className="bp-music-library-sort-menu" asChild>
                        <div role="dialog" aria-label="Ordenar músicas da biblioteca">
                          {LIBRARY_TRACK_SORTS.map((option) => (
                            <MusicButton
                              key={option.id}
                              focusId={`music-library-sort-${option.id}`}
                              type="button"
                              aria-pressed={option.id === tracksSort}
                              onClick={() => {
                                setTracksSort(option.id);
                                setLibraryFilter("tracks");
                                setSortOpen(false);
                              }}
                            >
                              {option.label}
                            </MusicButton>
                          ))}
                        </div>
                      </VerticalFocusGroup>
                    </NavigationLayer>
                  </FocusRegionContext.Provider>
                )}
                <GridFocusGroup regionId="music-library-content" autoScrollMode="row">
                {libraryFilter === "continue" && (
                  library.recentlyPlayed.length === 0 ? (
                    <p className="bp-music-empty">
                      Toque uma música para iniciar seu histórico e retomar rapidamente por aqui.
                    </p>
                  ) : (
                    <>
                      <div className="bp-music-continue-grid">
                        {library.recentlyPlayed
                          .slice(0, continueVisibleCount)
                          .map((track) => (
                            <div
                              key={`recent-${track.id}`}
                              className="bp-music-yt-card-wrap"
                            >
                              <MusicButton
                                type="button"
                                className="bp-music-continue-card"
                                menuTarget={{ kind: "track", track, source: "continue" }}
                                onClick={() =>
                                  handlePlayTrack(track, library.recentlyPlayed)
                                }
                              >
                                <img
                                  src={track.artworkUrl}
                                  alt={track.title}
                                  loading="lazy"
                                />
                                <div className="bp-music-continue-card__meta">
                                  <strong>{track.title}</strong>
                                  <span>{track.artist}</span>
                                </div>
                                <span
                                  className="bp-music-continue-card__play"
                                  aria-hidden="true"
                                >
                                  <PlayIcon size={16} weight="fill" />
                                </span>
                              </MusicButton>
                              <MusicItemMenuTriggerButton
                                target={{ kind: "track", track, source: "continue" }}
                              />
                            </div>
                          ))}
                      </div>
                      {continueVisibleCount < library.recentlyPlayed.length && (
                        <div
                          ref={continueSentinelRef}
                          className="bp-music-load-more"
                        >
                          <MusicButton
                            type="button"
                            className="bp-music-pill is-outline"
                            onClick={() =>
                              setContinueVisibleCount((prev) =>
                                Math.min(
                                  library.recentlyPlayed.length,
                                  prev + CONTINUE_PAGE_SIZE
                                )
                              )
                            }
                          >
                            Carregar mais (
                            {library.recentlyPlayed.length -
                              continueVisibleCount}{" "}
                            restantes)
                          </MusicButton>
                        </div>
                      )}
                    </>
                  )
                )}

                {libraryFilter === "playlists" && (
                  library.playlists.length === 0 ? (
                    <p className="bp-music-empty">
                      Nenhuma playlist ainda. Crie uma ou migre do Spotify / Apple Music.
                    </p>
                  ) : (
                    <div className="bp-music-grid">
                      {library.playlists.map((pl) => {
                        const mosaic = getPlaylistMosaicCovers(pl);
                        return (
                          <div key={pl.id} className="bp-music-yt-card-wrap">
                            <MusicButton
                              type="button"
                              className="bp-music-yt-card"
                              menuTarget={{ kind: "playlist", playlist: pl }}
                              onClick={() =>
                                pushDetail({ kind: "playlist", playlist: pl })
                              }
                            >
                              <div
                                className={`bp-music-yt-card__art ${mosaic.length >= 4 ? "is-mosaic" : ""}`}
                              >
                                {mosaic.length >= 4 ? (
                                  mosaic.slice(0, 4).map((src, i) => (
                                    <img key={i} src={src} alt="" />
                                  ))
                                ) : mosaic[0] || pl.artworkUrl ? (
                                  <img
                                    src={mosaic[0] || pl.artworkUrl}
                                    alt={pl.title}
                                  />
                                ) : (
                                  <div className="bp-music-yt-card__placeholder">
                                    Playlist
                                  </div>
                                )}
                              </div>
                              <strong>{pl.title}</strong>
                              <span>
                                {pl.tracks?.length ?? pl.trackCount ?? 0} músicas
                              </span>
                            </MusicButton>
                            <MusicItemMenuTriggerButton
                              target={{ kind: "playlist", playlist: pl }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {libraryFilter === "artists" && <MusicRecommendedArtists
                  signedIn={playerState.isSignedIn} savedCount={library.artists.length}
                  onOpenArtist={(artist) => pushDetail({ kind: "artist", artist })} />}

                {libraryFilter === "artists" && (
                  <section
                    className="bp-music-detail-section"
                    aria-label="Meus Artistas"
                  >
                    <h2>
                      Meus Artistas
                      {sortedArtists.length > 0 ? ` (${sortedArtists.length})` : ""}
                    </h2>
                    {sortedArtists.length === 0 ? (
                      <p className="bp-music-empty">
                        Nenhum artista salvo. Pesquise um artista ou conecte sua conta Apple Music / YouTube.
                      </p>
                    ) : (
                      <GridFocusGroup
                        regionId="music-saved-artists-grid"
                        autoScrollMode="row"
                        className="bp-music-grid"
                      >
                        {sortedArtists.map((artist) => (
                          <div key={artist.id} className="bp-music-yt-card-wrap">
                            <MusicButton
                              type="button"
                              className="bp-music-yt-card bp-music-yt-card--artist"
                              menuTarget={{ kind: "artist", artist }}
                              onClick={() =>
                                pushDetail({ kind: "artist", artist })
                              }
                            >
                              <div className="bp-music-yt-card__art">
                                {artist.artworkUrl ? (
                                  <img
                                    src={artist.artworkUrl}
                                    alt={artist.name}
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="bp-music-yt-card__placeholder">
                                    {artist.name.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <strong>{artist.name}</strong>
                              <span>Artista</span>
                            </MusicButton>
                            <MusicItemMenuTriggerButton
                              target={{ kind: "artist", artist }}
                            />
                            <MusicButton
                              type="button"
                              className="bp-music-yt-card__quick-remove"
                              title="Remover artista"
                              onClick={async () => {
                                await window.electron.musicRemoveArtist(artist.id);
                                await refreshLibrary();
                              }}
                            >
                              <TrashIcon size={15} />
                            </MusicButton>
                          </div>
                        ))}
                      </GridFocusGroup>
                    )}
                  </section>
                )}

                {libraryFilter === "albums" && (
                  library.albums.length === 0 ? (
                    <p className="bp-music-empty">
                      Nenhum álbum salvo ainda.
                    </p>
                  ) : (
                    <div className="bp-music-grid">
                      {library.albums.map((album) => (
                        <div key={album.id} className="bp-music-yt-card-wrap">
                          <MusicButton
                            type="button"
                            className="bp-music-yt-card"
                            menuTarget={{ kind: "album", album }}
                            onClick={() =>
                              pushDetail({ kind: "album", album })
                            }
                          >
                            <div className="bp-music-yt-card__art">
                              <img src={album.artworkUrl} alt={album.title} />
                            </div>
                            <strong>{album.title}</strong>
                            <span>{album.artist}</span>
                          </MusicButton>
                          <MusicItemMenuTriggerButton
                            target={{ kind: "album", album }}
                          />
                          <MusicButton
                            type="button"
                            className="bp-music-yt-card__quick-remove"
                            title="Remover álbum"
                            onClick={async () => {
                              await window.electron.musicRemoveAlbum(album.id);
                              await refreshLibrary();
                            }}
                          >
                            <TrashIcon size={15} />
                          </MusicButton>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {libraryFilter === "tracks" && (
                  library.tracks.length === 0 ? (
                    <p className="bp-music-empty">
                      Nenhuma música salva na biblioteca ainda.
                    </p>
                  ) : (
                    <div className="bp-music-track-rows">
                      {sortedLibraryTracks.map((track) => (
                        <div key={track.id} className="bp-music-track-row">
                          <MusicButton
                            type="button"
                            className="bp-music-track-row__main"
                            menuTarget={{ kind: "track", track, source: "library" }}
                            onClick={() =>
                              handlePlayTrack(track, sortedLibraryTracks)
                            }
                          >
                            <img
                              src={track.artworkUrl}
                              alt={track.title}
                              loading="lazy"
                            />
                            <div className="bp-music-track-row__info">
                              <strong>{track.title}</strong>
                              <span>{track.artist}</span>
                            </div>
                          </MusicButton>
                          <MusicItemMenuTriggerButton
                            className="bp-music-track-row__action is-inline"
                            target={{ kind: "track", track, source: "library" }}
                          />
                          <MusicButton
                            type="button"
                            className="bp-music-track-row__action"
                            title="Adicionar à playlist"
                            onClick={() => openPlaylistPicker([track])}
                          >
                            <ListPlusIcon size={18} />
                          </MusicButton>
                          <MusicButton
                            type="button"
                            className="bp-music-track-row__action is-danger"
                            title="Remover da biblioteca"
                            onClick={async () => {
                              await window.electron.musicRemoveTrack(track.id);
                              await refreshLibrary();
                            }}
                          >
                            <TrashIcon size={17} />
                          </MusicButton>
                        </div>
                      ))}
                    </div>
                  )
                )}
                </GridFocusGroup>
              </section>
            )}
            </GridFocusGroup>
          </div>
        </div>
      )}

      <GridFocusGroup
        regionId="music-bottom-bar"
        autoScrollMode="item"
        navigationOverrides={
          isFullscreen ? bottomBarOverrides : bottomBarTrappedOverrides
        }
      >
      <MusicFocusLockContext.Provider value={!isFullscreen && !playerBarActive}>
      <MusicBottomBar
        playFocusId="music-page-play-toggle"
        volumeFocusId="music-page-volume"
        onOpenArtist={openTrackArtist}
        onOpenAlbum={openTrackAlbum}
        state={playerState}
        isFullscreen={isFullscreen}
        videoControls={isFullscreen && videoOnly}
        videoTitle={inlineVideoTitle}
        qualityOpen={qualityOpen}
        onQualityOpenChange={(open) => {
          setQualityOpen(open);
          if (open) setQueueOpen(false);
        }}
        isQueueOpen={queueOpen}
        onControl={handleControl}
        onSeek={(sec) => void window.electron.musicSeek(sec)}
        onVolumeChange={(vol) => void window.electron.musicSetVolume(vol)}
        onToggleShuffle={() =>
          void window.electron.musicSetShuffle(!playerState.shuffle)
        }
        onToggleAutoNext={() =>
          void window.electron.musicSetAutoNext(playerState.autoNext === false)
        }
        onToggleQueue={() => {
          setQualityOpen(false);
          setQueueOpen((v) => !v);
        }}
        onCloseQueue={() => setQueueOpen(false)}
        onSelectQueueTrack={(track, queue) => {
          void handlePlayTrack(track, queue);
        }}
        onToggleLyrics={() => {
          setFullscreenVideoMode(false);
          setIsFullscreen(!isFullscreen || videoOnly);
        }}
        onToggleFullscreen={() => {
          setFullscreenVideoMode(false);
          setIsFullscreen((v) => !v);
        }}
      />
      </MusicFocusLockContext.Provider>
      </GridFocusGroup>

      <div className="bp-music-shortcuts">
        <span><b>LB / RB</b> Trocar aba</span>
        <span><b>A</b> Selecionar</span>
        <span><b>B</b> Voltar</span>
      </div>

      <MusicMigrateModal
        open={migrateOpen}
        progress={migrationProgress}
        onClose={() => setMigrateOpen(false)}
        onMigrateUrl={async (url) => {
          const prog = await window.electron.musicMigratePlaylistUrl(url);
          setMigrationProgress(prog);
        }}
        onMigrateFile={async (fileName, content) => {
          const prog = await window.electron.musicMigratePlaylistFile(
            fileName,
            content
          );
          setMigrationProgress(prog);
        }}
      />

      <MusicPlaylistPickerModal
        open={pickerState.open}
        tracks={pickerState.tracks}
        playlists={library.playlists}
        title={pickerState.title}
        onClose={() => setPickerState({ open: false, tracks: [] })}
        onSelectPlaylist={async (playlistId, tracks) => {
          await window.electron.musicAddTracksToPlaylist(playlistId, tracks);
          await refreshLibrary();
        }}
        onCreatePlaylist={async (name, tracks) => {
          await window.electron.musicCreatePlaylist(name, tracks);
          await refreshLibrary();
        }}
      />
    </GridFocusGroup>
    </MusicItemMenuProvider>
  );
}
