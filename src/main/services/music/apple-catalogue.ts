import type {
  MusicAlbum,
  MusicArtistDetails,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";
import { isRecentReleaseDate } from "./deezer-catalogue.js";

interface AppleItem {
  wrapperType?: string;
  artistId?: number;
  artistName?: string;
  primaryGenreName?: string;
  collectionId?: number;
  collectionName?: string;
  trackId?: number;
  trackName?: string;
  trackCount?: number;
  trackNumber?: number;
  discNumber?: number;
  trackTimeMillis?: number;
  artworkUrl100?: string;
  releaseDate?: string;
}

export type AppleCatalogueRequest = (
  params: Record<string, string>,
  endpoint?: string
) => Promise<AppleItem[]>;

let lastRequest = 0;

export const appleCatalogueRequest: AppleCatalogueRequest = async (
  params,
  endpoint = "lookup"
) => {
  const wait = Math.max(0, 150 - (Date.now() - lastRequest));
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequest = Date.now();

  const url = `https://itunes.apple.com/${endpoint}?${new URLSearchParams({
    country: "BR",
    limit: "100",
    ...params,
  })}`;

  let response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (response.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  }
  if (!response.ok) return [];

  const data = (await response.json()) as { results?: AppleItem[] };
  return Array.isArray(data.results) ? data.results : [];
};

const normalize = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const artwork = (row: AppleItem) =>
  (row.artworkUrl100 ?? "").replace(/100x100bb/, "600x600bb");

const albumFrom = (row: AppleItem): MusicAlbum => ({
  id: `apple-album:${row.collectionId}`,
  title: row.collectionName ?? "",
  artist: row.artistName ?? "",
  genres: row.primaryGenreName ? [row.primaryGenreName] : undefined,
  artworkUrl: artwork(row),
  year: row.releaseDate?.slice(0, 4),
});

const trackFrom = (row: AppleItem): MusicTrack => ({
  id: `apple-song:${row.trackId}`,
  catalogueId: `apple-song:${row.trackId}`,
  title: row.trackName ?? "",
  artist: row.artistName ?? "",
  genres: row.primaryGenreName ? [row.primaryGenreName] : undefined,
  album: row.collectionName,
  durationSec: (row.trackTimeMillis ?? 0) / 1000,
  artworkUrl: artwork(row),
  source: "catalogue",
  artistId: row.artistId ? `apple-artist:${row.artistId}` : undefined,
  albumId: row.collectionId ? `apple-album:${row.collectionId}` : undefined,
  releaseDate: row.releaseDate,
  isNew: isRecentReleaseDate(row.releaseDate),
});

function albumTracks(rows: AppleItem[], album: AppleItem): MusicTrack[] {
  return rows
    .filter(
      (row) =>
        row.wrapperType === "track" && row.collectionId === album.collectionId
    )
    .sort(
      (a, b) =>
        (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
        (a.trackNumber ?? 0) - (b.trackNumber ?? 0)
    )
    .map(trackFrom);
}

export async function getAppleCatalogueArtist(
  name: string,
  artistId?: string,
  request: AppleCatalogueRequest = appleCatalogueRequest
): Promise<MusicArtistDetails> {
  let id = artistId?.match(/^apple-artist:(\d+)$/)?.[1];
  if (!id) {
    const result = await request(
      { term: name, entity: "musicArtist", limit: "10" },
      "search"
    );
    const exact = result.filter(
      (row) => normalize(row.artistName ?? "") === normalize(name)
    );
    const best = exact[0] ?? result[0];
    if (!best?.artistId) {
      throw new Error("Artista indisponível no catálogo Apple.");
    }
    id = String(best.artistId);
  }

  const [albumRows, songRows] = await Promise.all([
    request({ id, entity: "album", limit: "50" }),
    request({ id, entity: "song", limit: "30" }),
  ]);

  const artist =
    albumRows.find((row) => row.wrapperType === "artist") ??
    songRows.find((row) => row.wrapperType === "artist");
  const collections = albumRows.filter(
    (row) => row.wrapperType === "collection" && row.collectionId
  );

  const seenAlbums = new Set<string>();
  const albums = collections
    .filter((c) => {
      const key = normalize(c.collectionName ?? "");
      if (!key || seenAlbums.has(key)) return false;
      seenAlbums.add(key);
      return true;
    })
    .map(albumFrom)
    .sort(
      (a, b) =>
        (b.year ?? "").localeCompare(a.year ?? "") ||
        a.title.localeCompare(b.title)
    );

  const rawTracks = songRows
    .filter((row) => row.wrapperType === "track" && row.trackId)
    .map(trackFrom);
  const topTracks = [
    ...rawTracks.filter((t) => t.isNew),
    ...rawTracks.filter((t) => !t.isNew),
  ];

  return {
    id: `apple-artist:${id}`,
    name: artist?.artistName || name,
    artworkUrl: albums[0]?.artworkUrl || topTracks[0]?.artworkUrl || "",
    bannerUrl: albums[0]?.artworkUrl || topTracks[0]?.artworkUrl || "",
    albums,
    topTracks,
    videos: [],
    liveShows: [],
    catalogueComplete: true,
    catalogueSource: "Apple Music",
  };
}

export async function getAppleCatalogueAlbum(
  title: string,
  artist: string,
  albumId?: string,
  request: AppleCatalogueRequest = appleCatalogueRequest
): Promise<MusicAlbum> {
  let id = albumId?.match(/^apple-album:(\d+)$/)?.[1];
  if (!id) {
    const results = await request(
      { term: `${artist} ${title}`, entity: "album", limit: "15" },
      "search"
    );
    const exact = results.find(
      (row) =>
        normalize(row.collectionName ?? "") === normalize(title) &&
        normalize(row.artistName ?? "") === normalize(artist)
    );
    const best = exact ?? results[0];
    if (!best?.collectionId) {
      throw new Error("Álbum indisponível no catálogo Apple.");
    }
    id = String(best.collectionId);
  }

  const data = await request({ id, entity: "song", limit: "100" });
  const header = data.find(
    (row) => row.wrapperType === "collection" && String(row.collectionId) === id
  );
  if (!header) throw new Error("Álbum indisponível no catálogo Apple.");
  return {
    ...albumFrom(header),
    tracks: albumTracks(data, header),
    catalogueComplete: true,
  };
}

export async function getRecentCatalogueAlbums(
  seeds: string[],
  request = appleCatalogueRequest
): Promise<MusicAlbum[]> {
  const result = await request(
    { term: seeds[0] || "new music", entity: "album", limit: "30" },
    "search"
  );
  const currentYear = new Date().getFullYear();
  const seen = new Set<number>();
  return result
    .filter(
      (row) =>
        row.collectionId &&
        row.collectionName &&
        row.artistName &&
        Number(row.releaseDate?.slice(0, 4)) >= currentYear - 2 &&
        !seen.has(row.collectionId) &&
        Boolean(seen.add(row.collectionId))
    )
    .sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""))
    .map(albumFrom);
}
