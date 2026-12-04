import type {
  MusicAlbum,
  MusicArtistDetails,
  MusicArtistVideo,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";
import {
  getAppleCatalogueAlbum,
  getAppleCatalogueArtist,
} from "./apple-catalogue.js";
import {
  getDeezerAlbumDetails,
  getDeezerArtistDetails,
  getDeezerRelatedArtists,
} from "./deezer-catalogue.js";
import {
  parseYoutubeTracks,
  readYoutubeInitialData,
} from "./youtube-search-parser.js";
import {
  cleanAndDeduplicateArtistTracks,
  filterOfficialLiveVideos,
} from "./music-content-filter.js";

const artists = new Map<
  string,
  { expires: number; data: MusicArtistDetails }
>();
const albums = new Map<string, { expires: number; data: MusicAlbum }>();
const artistLoads = new Map<string, Promise<MusicArtistDetails>>();
const albumLoads = new Map<string, Promise<MusicAlbum>>();

export function clearArtistCatalogueCache(): void {
  artists.clear();
  albums.clear();
}

export async function fetchArtistVideos(
  query: string,
  limit = 10
): Promise<MusicArtistVideo[]> {
  try {
    const response = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!response.ok) return [];
    return parseYoutubeTracks(
      readYoutubeInitialData(await response.text()),
      limit
    ).map((track) => ({
      id: track.id,
      title: track.title,
      artist: track.artist,
      thumbnailUrl: track.artworkUrl,
      url: `https://www.youtube.com/watch?v=${track.id}`,
    }));
  } catch {
    return [];
  }
}

async function resolveArtistCatalogue(
  name: string,
  artistId?: string
): Promise<MusicArtistDetails> {
  if (artistId?.startsWith("apple-artist:")) {
    const apple = await getAppleCatalogueArtist(name, artistId).catch(
      () => null
    );
    if (apple) return apple;
  }

  const deezer = await getDeezerArtistDetails(name, artistId).catch(() => null);
  if (deezer) return deezer;

  const apple = await getAppleCatalogueArtist(name).catch(() => null);
  if (apple) return apple;

  return {
    id: artistId || `artist-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    name,
    artworkUrl: "",
    bannerUrl: "",
    topTracks: [],
    albums: [],
    videos: [],
    liveShows: [],
    catalogueComplete: false,
  };
}

export async function getArtistDetails(
  name: string,
  artistId?: string
): Promise<MusicArtistDetails> {
  const key = `${name.toLowerCase().trim()}:${artistId ?? ""}`;
  const cached = artists.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  const existing = artistLoads.get(key);
  if (existing) return existing;

  const load = (async () => {
    const [data, videos, liveShows] = await Promise.all([
      resolveArtistCatalogue(name, artistId),
      fetchArtistVideos(`${name} official music video`, 12)
        .then((v) => filterOfficialLiveVideos(v, name, 8))
        .catch(() => []),
      fetchArtistVideos(`${name} live show concert performance`, 12)
        .then((v) => filterOfficialLiveVideos(v, name, 8))
        .catch(() => []),
    ]);

    const similarArtists =
      data.similarArtists && data.similarArtists.length > 0
        ? data.similarArtists
        : await getDeezerRelatedArtists(name, 14).catch(() => []);

    const artwork = data.artworkUrl || videos[0]?.thumbnailUrl || "";
    const result: MusicArtistDetails = {
      ...data,
      artworkUrl: artwork,
      bannerUrl: data.bannerUrl || artwork,
      videos,
      liveShows,
      similarArtists,
      topTracks: cleanAndDeduplicateArtistTracks(data.topTracks, name).map(
        (track) => ({
          ...track,
          artworkUrl: track.artworkUrl || artwork,
        })
      ),
    };
    artists.set(key, { expires: Date.now() + 30 * 60 * 1000, data: result });
    return result;
  })();

  artistLoads.set(key, load);
  try {
    return await load;
  } finally {
    artistLoads.delete(key);
  }
}

export async function getAlbumDetails(
  title: string,
  artist: string,
  existingTracks?: MusicTrack[],
  albumId?: string
): Promise<MusicAlbum> {
  const key = `${title.toLowerCase()}:${artist.toLowerCase()}:${albumId ?? ""}`;
  const cached = albums.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  const existing = albumLoads.get(key);
  if (existing) return existing;

  const load = (async (): Promise<MusicAlbum> => {
    if (albumId?.startsWith("apple-album:")) {
      const apple = await getAppleCatalogueAlbum(title, artist, albumId).catch(
        () => null
      );
      if (apple) return apple;
    }

    const deezer = await getDeezerAlbumDetails(title, artist, albumId).catch(
      () => null
    );
    if (deezer) return deezer;

    const apple = await getAppleCatalogueAlbum(title, artist).catch(() => null);
    if (apple) return apple;

    return {
      id: albumId || `album-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      title,
      artist,
      artworkUrl: existingTracks?.[0]?.artworkUrl || "",
      tracks: existingTracks ?? [],
      catalogueComplete: false,
    };
  })().then((data) => {
    albums.set(key, { expires: Date.now() + 30 * 60 * 1000, data });
    return data;
  });

  albumLoads.set(key, load);
  try {
    return await load;
  } finally {
    albumLoads.delete(key);
  }
}
