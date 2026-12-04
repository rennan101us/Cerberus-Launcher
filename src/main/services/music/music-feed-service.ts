import type {
  MusicNovidadesCategory,
  MusicRadioShelf,
} from "../../../types/ipc/music.ipc.types";
import { fetchArtistVideos } from "./artist-catalogue-service.js";
import {
  getDeezerArtistDetails,
  getDeezerChartAlbums,
  getDeezerChartTracks,
  getDeezerRadioShelves,
  getDeezerRelatedArtists,
} from "./deezer-catalogue.js";
import {
  cleanAndDeduplicateArtistTracks,
  filterOfficialLiveVideos,
} from "./music-content-filter.js";
import { musicStore } from "./music-store.js";

const FEED_CACHE_TTL_MS = 15 * 60 * 1000;
const novidadesCache = new Map<
  string,
  { expires: number; data: MusicNovidadesCategory[] }
>();
const radioCache = new Map<
  string,
  { expires: number; data: MusicRadioShelf[] }
>();

async function getUserSavedArtists(limit = 24): Promise<string[]> {
  const lib = await musicStore.getUserLibrary();
  const playlistArtists = lib.playlists.flatMap((pl) =>
    (pl.tracks ?? []).map((t) => t.artist).filter(Boolean)
  );
  const raw = [
    ...lib.artists.map((a) => a.name),
    ...lib.albums.map((a) => a.artist),
    ...lib.tracks.map((t) => t.artist),
    ...lib.recentlyPlayed.map((t) => t.artist),
    ...playlistArtists,
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of raw) {
    const clean = (name || "").replace(/\s*-\s*Topic$/i, "").trim();
    if (!clean || /^youtube music$/i.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

export async function getNovidadesPage(
  page = 0
): Promise<MusicNovidadesCategory[]> {
  const safePage = Math.max(0, Math.floor(page));
  const savedArtists = await getUserSavedArtists(24);
  const cacheKey = `${safePage}:${savedArtists.join("|")}`;
  const hit = novidadesCache.get(cacheKey);
  if (hit && hit.expires > Date.now()) return hit.data;

  const categories: MusicNovidadesCategory[] = [];

  if (safePage === 0) {
    if (savedArtists.length > 0) {
      const primary = savedArtists[0];
      const secondary = savedArtists[1];

      const [primaryDetails, secondaryDetails, chartAlbums, liveVideos] =
        await Promise.all([
          getDeezerArtistDetails(primary).catch(() => null),
          secondary
            ? getDeezerArtistDetails(secondary).catch(() => null)
            : Promise.resolve(null),
          getDeezerChartAlbums(12).catch(() => []),
          fetchArtistVideos(`${primary} live concert performance official`, 10)
            .then((vids) => filterOfficialLiveVideos(vids, primary, 8))
            .catch(() => []),
        ]);

      const primaryTracks = cleanAndDeduplicateArtistTracks(
        primaryDetails?.topTracks ?? [],
        primary
      ).slice(0, 14);
      if (primaryTracks.length > 0) {
        categories.push({
          id: `novidades-artist-${primary.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: `Destaques de ${primary}`,
          kind: "tracks",
          tracks: primaryTracks,
        });
      }

      const combinedAlbums = [
        ...(primaryDetails?.albums.slice(0, 6) ?? []),
        ...(secondaryDetails?.albums.slice(0, 6) ?? []),
      ];
      const albumsToShow =
        combinedAlbums.length > 0 ? combinedAlbums : chartAlbums;
      if (albumsToShow.length > 0) {
        categories.push({
          id: "novidades-albums",
          title:
            combinedAlbums.length > 0
              ? "Álbuns dos seus artistas"
              : "Álbuns em destaque",
          kind: "albums",
          albums: albumsToShow,
        });
      }

      if (liveVideos.length > 0) {
        categories.push({
          id: `novidades-live-${primary.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: `Shows e Lives de ${primary}`,
          kind: "videos",
          videos: liveVideos,
        });
      }

      const secondaryTracks = secondary
        ? cleanAndDeduplicateArtistTracks(
            secondaryDetails?.topTracks ?? [],
            secondary
          ).slice(0, 14)
        : [];
      if (secondary && secondaryTracks.length > 0) {
        categories.push({
          id: `novidades-artist-${secondary.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: `Destaques de ${secondary}`,
          kind: "tracks",
          tracks: secondaryTracks,
        });
      }
    }

    // Always ensure Novidades has rich official catalog content even on fresh library
    if (categories.length === 0) {
      const [chartTracks, chartAlbums] = await Promise.all([
        getDeezerChartTracks(16).catch(() => []),
        getDeezerChartAlbums(14).catch(() => []),
      ]);
      if (chartTracks.length > 0) {
        categories.push({
          id: "novidades-top-tracks",
          title: "Músicas em alta",
          kind: "tracks",
          tracks: chartTracks,
        });
      }
      if (chartAlbums.length > 0) {
        categories.push({
          id: "novidades-top-albums",
          title: "Álbuns em destaque",
          kind: "albums",
          albums: chartAlbums,
        });
      }
    }

    novidadesCache.set(cacheKey, {
      expires: Date.now() + FEED_CACHE_TTL_MS,
      data: categories,
    });
    return categories;
  }

  const artistIndex = 1 + safePage;
  if (artistIndex < savedArtists.length) {
    const artist = savedArtists[artistIndex];
    const [details, liveVids] = await Promise.all([
      getDeezerArtistDetails(artist).catch(() => null),
      fetchArtistVideos(`${artist} live concert official`, 10)
        .then((vids) => filterOfficialLiveVideos(vids, artist, 6))
        .catch(() => []),
    ]);

    const tracks = cleanAndDeduplicateArtistTracks(
      details?.topTracks ?? [],
      artist
    ).slice(0, 14);
    if (tracks.length > 0) {
      categories.push({
        id: `novidades-artist-${artist.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        title: `Destaques de ${artist}`,
        kind: "tracks",
        tracks,
      });
    }
    if (liveVids.length > 0) {
      categories.push({
        id: `novidades-live-${artist.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        title: `Shows e Lives de ${artist}`,
        kind: "videos",
        videos: liveVids,
      });
    }
  }

  novidadesCache.set(cacheKey, {
    expires: Date.now() + FEED_CACHE_TTL_MS,
    data: categories,
  });
  return categories;
}

export async function getRadioShelvesPage(
  page = 0
): Promise<MusicRadioShelf[]> {
  const safePage = Math.max(0, Math.floor(page));
  const seedArtists = await getUserSavedArtists(6);
  const cacheKey = `${safePage}:${seedArtists.join("|")}`;
  const hit = radioCache.get(cacheKey);
  if (hit && hit.expires > Date.now()) return hit.data;

  const shelves: MusicRadioShelf[] = [];

  if (safePage === 0 && seedArtists.length > 0) {
    const artistMixes = await Promise.all(
      seedArtists.slice(0, 2).map(async (artist): Promise<MusicRadioShelf | null> => {
        const [selfDetails, related] = await Promise.all([
          getDeezerArtistDetails(artist).catch(() => null),
          getDeezerRelatedArtists(artist, 4).catch(() => []),
        ]);
        const relatedDetails = await Promise.all(
          related.slice(0, 3).map((r) =>
            getDeezerArtistDetails(r.name, r.id).catch(() => null)
          )
        );
        const tracks = [
          ...(selfDetails?.topTracks.slice(0, 5) ?? []),
          ...relatedDetails.flatMap((d) => d?.topTracks.slice(0, 4) ?? []),
        ].slice(0, 16);
        if (tracks.length === 0) return null;
        return {
          id: `radio-mix-${artist.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: `Mix de ${artist}`,
          tracks,
        };
      })
    );
    for (const mix of artistMixes) {
      if (mix) shelves.push(mix);
    }
  }

  const deezerRadios = await getDeezerRadioShelves(safePage, 3).catch(() => []);
  shelves.push(...deezerRadios);

  radioCache.set(cacheKey, {
    expires: Date.now() + FEED_CACHE_TTL_MS,
    data: shelves,
  });
  return shelves;
}
