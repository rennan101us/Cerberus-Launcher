import {
  matchesMusicGenre,
  normalizeMusicGenreText,
} from "../../../shared/music-genres";
import type {
  MusicAlbum,
  MusicPlaylist,
} from "../../../types/ipc/music.ipc.types";
import { appleCatalogueRequest } from "./apple-catalogue";
import { lookupKnownArtistGenres } from "./music-artist-genres";
import { musicStore } from "./music-store";

const artistGenres = new Map<string, Promise<string[]>>();

function getArtistGenres(artist: string): Promise<string[]> {
  const key = normalizeMusicGenreText(artist);
  if (!key) return Promise.resolve([]);
  const existing = artistGenres.get(key);
  if (existing) return existing;
  const lookup = appleCatalogueRequest(
    {
      term: artist,
      media: "music",
      entity: "musicArtist",
      limit: "12",
    },
    "search"
  )
    .then((items) =>
      items
        .filter(
          (item) => normalizeMusicGenreText(item.artistName ?? "") === key
        )
        .flatMap((item) =>
          item.primaryGenreName ? [item.primaryGenreName] : []
        )
    )
    .catch(() => []);
  if (artistGenres.size >= 1000) artistGenres.clear();
  artistGenres.set(key, lookup);
  return lookup;
}

export async function createMusicGenreFilter() {
  const blocked = (await musicStore.getSettings()).blockedGenres ?? [];
  const matches = (label: string) =>
    blocked.some((genre) => matchesMusicGenre(label, genre));
  const excluded = async (artist: string, genres: string[] = []) =>
    blocked.length > 0 &&
    (lookupKnownArtistGenres(artist).some((genre) => blocked.includes(genre)) ||
      genres.some(matches) ||
      (await getArtistGenres(artist)).some(matches));
  const items = async <T extends { artist: string; genres?: string[] }>(
    entries: T[]
  ) => {
    if (!blocked.length) return entries;
    const allowed = await Promise.all(
      entries.map(
        async (entry) => !(await excluded(entry.artist, entry.genres))
      )
    );
    return entries.filter((_, index) => allowed[index]);
  };
  const albums = async (entries: MusicAlbum[]) =>
    Promise.all(
      (await items(entries)).map(async (entry) => ({
        ...entry,
        tracks: entry.tracks && (await items(entry.tracks)),
      }))
    );
  const playlists = async (entries: MusicPlaylist[]) => {
    if (!blocked.length) return entries;
    const filtered = await Promise.all(
      entries
        .filter((entry) => !matches(entry.title))
        .map(async (entry) => {
          if (!entry.tracks?.length) return entry;
          const tracks = await items(entry.tracks);
          return tracks.length
            ? { ...entry, tracks, trackCount: tracks.length }
            : null;
        })
    );
    return filtered.filter((entry): entry is MusicPlaylist => entry !== null);
  };
  return { matches, excluded, items, albums, playlists };
}
