import { getRecentCatalogueAlbums } from "./apple-catalogue";
import type {
  MusicNovidadesCategory,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";
import { musicStore } from "./music-store";
import { filterAndDedupePodcasts } from "./podcast-filter";
import { ytMusicEngine } from "./ytmusic-engine";

export { getArtistDetails, getAlbumDetails } from "./artist-catalogue-service";
export { getUnifiedUserLibrary } from "./youtube-library-service";
export { clearArtistCatalogueCache as clearMusicCatalogCache } from "./artist-catalogue-service";

export async function searchPodcasts(
  query: string,
  limit = 16
): Promise<MusicTrack[]> {
  const clean = query.trim();
  const q = clean
    ? `${clean} podcast`
    : "podcast entretenimento cultura tecnologia games";
  const [raw, settings] = await Promise.all([
    ytMusicEngine.searchTracks(q, limit * 2),
    musicStore.getSettings(),
  ]);
  return filterAndDedupePodcasts(raw, settings.blockPoliticalPodcasts, limit);
}

export async function getPersonalizedRadios(): Promise<MusicTrack[]> {
  const lib = await musicStore.getUserLibrary();
  const seedArtists = Array.from(
    new Set([
      ...lib.recentlyPlayed.map((t) => t.artist).filter(Boolean),
      ...lib.artists.map((a) => a.name).filter(Boolean),
      ...lib.tracks.map((t) => t.artist).filter(Boolean),
    ])
  ).slice(0, 3);

  if (seedArtists.length === 0) {
    return ytMusicEngine.searchTracks(
      "lofi chill synthwave rock pop radio mix",
      16
    );
  }

  const queries = seedArtists.map(
    (a) => `${a} radio mix similar artists genre`
  );
  const batches = await Promise.all(
    queries.map((q) => ytMusicEngine.searchTracks(q, 8))
  );
  const seen = new Set<string>();
  const combined: MusicTrack[] = [];
  for (const list of batches) {
    for (const t of list) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        combined.push(t);
      }
    }
  }
  return combined.slice(0, 20);
}

export async function getNovidadesCategories(): Promise<
  MusicNovidadesCategory[]
> {
  const lib = await musicStore.getUserLibrary();
  const seedArtists = Array.from(
    new Set([
      ...lib.recentlyPlayed.map((t) => t.artist).filter(Boolean),
      ...lib.artists.map((a) => a.name).filter(Boolean),
      ...lib.tracks.map((t) => t.artist).filter(Boolean),
    ])
  ).slice(0, 3);

  const categories: MusicNovidadesCategory[] = [];

  if (seedArtists.length > 0) {
    const primaryArtist = seedArtists[0];
    const [artistNew, similarNew] = await Promise.all([
      ytMusicEngine.searchTracks(`${primaryArtist} new release 2025 2026`, 10),
      ytMusicEngine.searchTracks(
        `${seedArtists.slice(0, 2).join(" ")} similar artists new music`,
        10
      ),
    ]);
    if (artistNew.length > 0) {
      categories.push({
        id: "novidades-for-you",
        title: `Novidades de ${primaryArtist}`,
        subtitle: "Baseado no que você escutou no Cerberus",
        kind: "tracks",
        tracks: artistNew,
      });
    }
    if (similarNew.length > 0) {
      categories.push({
        id: "novidades-similar",
        title: "Lançamentos para você",
        subtitle: `Porque você ouve ${seedArtists.join(", ")}`,
        kind: "tracks",
        tracks: similarNew,
      });
    }
  }

  const [newReleases, newAlbums] = await Promise.all([
    ytMusicEngine.searchTracks("new music releases 2026 official audio", 12),
    getRecentCatalogueAlbums(seedArtists).catch(() => []),
  ]);

  if (newReleases.length > 0) {
    categories.push({
      id: "novidades-singles",
      title: "Novos lançamentos",
      subtitle: "Músicas recém-lançadas",
      kind: "tracks",
      tracks: newReleases,
    });
  }

  if (newAlbums.length > 0) {
    categories.push({
      id: "novidades-albums",
      title: "Novos álbuns e EPs",
      subtitle: "Lançamentos identificados no catálogo",
      kind: "albums",
      albums: newAlbums,
    });
  }

  return categories;
}
