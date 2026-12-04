import type {
  MusicAlbum,
  MusicArtist,
  MusicArtistDetails,
  MusicRadioShelf,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";

const DEEZER_API = "https://api.deezer.com";

interface DeezerArtistItem {
  id: number;
  name: string;
  nb_fan?: number;
  picture_xl?: string;
  picture_big?: string;
  picture_medium?: string;
}

interface DeezerAlbumItem {
  id: number;
  title: string;
  release_date?: string;
  cover_xl?: string;
  cover_big?: string;
  cover_medium?: string;
  artist?: { id?: number; name?: string };
  tracks?: { data?: DeezerTrackItem[] };
}

interface DeezerTrackItem {
  id: number;
  title: string;
  duration?: number;
  isrc?: string;
  artist?: { id?: number; name?: string };
  album?: { id?: number; title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
}

interface DeezerRadioItem {
  id: number;
  title: string;
}

export interface DeezerCatalogueTrack extends MusicTrack {
  isrc?: string;
}

const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();

async function deezerFetch<T>(path: string, timeoutMs = 10000): Promise<T | null> {
  const res = await fetch(`${DEEZER_API}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) return null;
  const json = (await res.json()) as T & { error?: unknown };
  if (json && typeof json === "object" && "error" in json && json.error) return null;
  return json;
}

const artistArt = (a?: DeezerArtistItem): string =>
  a?.picture_xl || a?.picture_big || a?.picture_medium || "";

const albumArt = (a?: { cover_xl?: string; cover_big?: string; cover_medium?: string }): string =>
  a?.cover_xl || a?.cover_big || a?.cover_medium || "";

function mapDeezerTrack(
  item: DeezerTrackItem,
  fallback?: { id?: string; title?: string; artworkUrl?: string; artist?: string }
): DeezerCatalogueTrack {
  return {
    id: `deezer-${item.id}`,
    catalogueId: `deezer-${item.id}`,
    title: item.title,
    artist: item.artist?.name || fallback?.artist || "Artista",
    artistId: item.artist?.id ? `deezer-artist-${item.artist.id}` : undefined,
    album: item.album?.title || fallback?.title,
    albumId: item.album?.id ? `deezer-album-${item.album.id}` : fallback?.id,
    durationSec: item.duration ?? 0,
    artworkUrl: albumArt(item.album) || fallback?.artworkUrl || "",
    source: "catalogue",
    isrc: item.isrc,
  };
}

function mapDeezerAlbum(item: DeezerAlbumItem, fallbackArtist?: string): MusicAlbum {
  const artwork = albumArt(item);
  const artistName = item.artist?.name || fallbackArtist || "Artista";
  const albumId = `deezer-album-${item.id}`;
  const tracks = item.tracks?.data?.map((t) =>
    mapDeezerTrack(t, { id: albumId, title: item.title, artworkUrl: artwork, artist: artistName })
  );
  return {
    id: albumId,
    title: item.title,
    artist: artistName,
    artworkUrl: artwork,
    year: item.release_date?.slice(0, 4),
    tracks,
    catalogueComplete: Boolean(tracks && tracks.length > 0),
  };
}

export async function searchDeezerTracks(query: string, limit = 16): Promise<DeezerCatalogueTrack[]> {
  const clean = query.trim();
  if (!clean) return [];
  const json = await deezerFetch<{ data?: DeezerTrackItem[] }>(
    `/search/track?q=${encodeURIComponent(clean)}&limit=${limit}`
  );
  return (json?.data ?? []).map((item) => mapDeezerTrack(item));
}

async function resolveDeezerArtistId(name: string, artistId?: string): Promise<DeezerArtistItem | null> {
  const numericId = artistId?.match(/^deezer-artist[:-](\d+)$/)?.[1];
  if (numericId) {
    const direct = await deezerFetch<DeezerArtistItem>(`/artist/${numericId}`);
    if (direct?.id) return direct;
  }
  const clean = name.replace(/\s*-\s*Topic$/i, "").trim();
  if (!clean) return null;
  const search = await deezerFetch<{ data?: DeezerArtistItem[] }>(
    `/search/artist?q=${encodeURIComponent(clean)}&limit=10`
  );
  const list = search?.data ?? [];
  if (list.length === 0) return null;
  const target = normalize(clean);
  const exact = list.filter((a) => normalize(a.name) === target);
  const pool = exact.length > 0 ? exact : list;
  pool.sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0));
  return pool[0] ?? null;
}

const NEW_RELEASE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

export function isRecentReleaseDate(
  releaseDate?: string,
  nowMs = Date.now(),
  windowDays = 90
): boolean {
  if (!releaseDate) return false;
  const parsed = Date.parse(releaseDate);
  if (!Number.isFinite(parsed)) return false;
  const diff = nowMs - parsed;
  const maxAge = windowDays === 90 ? NEW_RELEASE_WINDOW_MS : windowDays * 24 * 60 * 60 * 1000;
  return diff >= -7 * 24 * 60 * 60 * 1000 && diff <= maxAge;
}

export async function getDeezerArtistDetails(
  name: string,
  artistId?: string
): Promise<MusicArtistDetails | null> {
  const artist = await resolveDeezerArtistId(name, artistId);
  if (!artist?.id) return null;

  const [topJson, albumsJson, relatedJson] = await Promise.all([
    deezerFetch<{ data?: DeezerTrackItem[] }>(`/artist/${artist.id}/top?limit=30`),
    deezerFetch<{ data?: DeezerAlbumItem[] }>(`/artist/${artist.id}/albums?limit=100`),
    deezerFetch<{ data?: DeezerArtistItem[] }>(`/artist/${artist.id}/related?limit=14`),
  ]);

  const portrait = artistArt(artist);
  const rawAlbums = albumsJson?.data ?? [];
  const latestAlbum = [...rawAlbums]
    .filter((a) => isRecentReleaseDate(a.release_date))
    .sort((a, b) => (b.release_date ?? "").localeCompare(a.release_date ?? ""))[0];

  let newReleaseTracks: DeezerCatalogueTrack[] = [];
  if (latestAlbum?.id) {
    const fullLatest = await deezerFetch<DeezerAlbumItem>(`/album/${latestAlbum.id}`).catch(() => null);
    const latestArt = albumArt(fullLatest ?? latestAlbum) || portrait;
    newReleaseTracks = (fullLatest?.tracks?.data ?? []).slice(0, 4).map((t) => ({
      ...mapDeezerTrack(t, {
        id: `deezer-album-${latestAlbum.id}`,
        title: latestAlbum.title,
        artworkUrl: latestArt,
        artist: artist.name,
      }),
      isNew: true,
      releaseDate: latestAlbum.release_date,
    }));
  }

  const newKeys = new Set(newReleaseTracks.map((t) => normalize(t.title)));
  const topList = (topJson?.data ?? []).map((item) => {
    const mapped = mapDeezerTrack(item, { artist: artist.name, artworkUrl: portrait });
    return newKeys.has(normalize(mapped.title))
      ? { ...mapped, isNew: true, releaseDate: latestAlbum?.release_date }
      : mapped;
  });
  const topTracks = [...newReleaseTracks, ...topList];

  const seenAlbums = new Set<string>();
  const albums = rawAlbums
    .filter((a) => {
      const key = normalize(a.title);
      if (!key || seenAlbums.has(key)) return false;
      seenAlbums.add(key);
      return true;
    })
    .map((a) => mapDeezerAlbum(a, artist.name))
    .sort((a, b) => (b.year ?? "").localeCompare(a.year ?? ""));

  const similarArtists: MusicArtist[] = (relatedJson?.data ?? []).map((a) => ({
    id: `deezer-artist-${a.id}`,
    name: a.name,
    artworkUrl: artistArt(a),
  }));

  return {
    id: `deezer-artist-${artist.id}`,
    name: artist.name || name,
    artworkUrl: portrait || albums[0]?.artworkUrl || "",
    bannerUrl: portrait || albums[0]?.artworkUrl || "",
    monthlyListeners:
      typeof artist.nb_fan === "number" && artist.nb_fan > 0
        ? `${artist.nb_fan.toLocaleString("pt-BR")} fãs`
        : undefined,
    topTracks,
    albums,
    videos: [],
    liveShows: [],
    similarArtists,
    catalogueComplete: true,
    catalogueSource: "Deezer",
  };
}

export async function getDeezerAlbumDetails(
  title: string,
  artist: string,
  albumId?: string
): Promise<MusicAlbum | null> {
  let numericId = albumId?.match(/^deezer-album[:-](\d+)$/)?.[1];
  if (!numericId) {
    const q = `${artist} ${title}`.trim();
    const search = await deezerFetch<{ data?: DeezerAlbumItem[] }>(
      `/search/album?q=${encodeURIComponent(q)}&limit=10`
    );
    const list = search?.data ?? [];
    const targetTitle = normalize(title);
    const targetArtist = normalize(artist);
    const exact = list.find(
      (a) =>
        normalize(a.title) === targetTitle &&
        (!targetArtist || normalize(a.artist?.name ?? "").includes(targetArtist))
    );
    const best = exact ?? list[0];
    if (best?.id) numericId = String(best.id);
  }
  if (!numericId) return null;
  const full = await deezerFetch<DeezerAlbumItem>(`/album/${numericId}`);
  return full?.id ? mapDeezerAlbum(full, artist) : null;
}

export async function getDeezerRelatedArtists(artistName: string, limit = 12): Promise<MusicArtist[]> {
  const artist = await resolveDeezerArtistId(artistName);
  if (!artist?.id) return [];
  const rel = await deezerFetch<{ data?: DeezerArtistItem[] }>(
    `/artist/${artist.id}/related?limit=${limit}`
  );
  return (rel?.data ?? []).map((a) => ({
    id: `deezer-artist-${a.id}`,
    name: a.name,
    artworkUrl: artistArt(a),
  }));
}

export async function getDeezerRelatedArtistNames(artistName: string, limit = 8): Promise<string[]> {
  return (await getDeezerRelatedArtists(artistName, limit)).map((a) => a.name).filter(Boolean);
}

export async function getDeezerChartArtists(limit = 24): Promise<MusicArtist[]> {
  const json = await deezerFetch<{ data?: DeezerArtistItem[] }>(`/chart/0/artists?limit=${limit}`);
  return (json?.data ?? []).map((a) => ({
    id: `deezer-artist-${a.id}`,
    name: a.name,
    artworkUrl: artistArt(a),
  }));
}

export async function getDeezerChartTracks(limit = 20): Promise<MusicTrack[]> {
  const json = await deezerFetch<{ data?: DeezerTrackItem[] }>(`/chart/0/tracks?limit=${limit}`);
  return (json?.data ?? []).map((t) => mapDeezerTrack(t));
}

export async function getDeezerChartAlbums(limit = 16): Promise<MusicAlbum[]> {
  const json = await deezerFetch<{ data?: DeezerAlbumItem[] }>(`/chart/0/albums?limit=${limit}`);
  return (json?.data ?? []).map((a) => mapDeezerAlbum(a));
}

export async function getDeezerRadioShelves(page = 0, batchSize = 3): Promise<MusicRadioShelf[]> {
  const listJson = await deezerFetch<{ data?: DeezerRadioItem[] }>("/radio/lists");
  const radios = listJson?.data ?? [];
  if (radios.length === 0) return [];
  const start = page * batchSize;
  const slice = radios.slice(start, start + batchSize);

  const resolved = await Promise.all(
    slice.map(async (radio): Promise<MusicRadioShelf | null> => {
      const tracksJson = await deezerFetch<{ data?: DeezerTrackItem[] }>(`/radio/${radio.id}/tracks?limit=16`);
      const tracks = (tracksJson?.data ?? []).map((t) => mapDeezerTrack(t));
      return { id: `deezer-radio-${radio.id}`, title: `Rádio ${radio.title}`, tracks };
    })
  );
  return resolved.filter((s): s is MusicRadioShelf => s !== null);
}
