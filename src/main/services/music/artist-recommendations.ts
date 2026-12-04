import type {
  MusicArtist,
  MusicArtistRecommendations,
} from "../../../types/ipc/music.ipc.types";
import {
  getDeezerChartArtists,
  getDeezerRelatedArtists,
} from "./deezer-catalogue.js";
import { musicStore } from "./music-store.js";

export async function getRecommendedArtists(): Promise<MusicArtistRecommendations> {
  const library = await musicStore.getUserLibrary();
  const savedNames = new Set(
    library.artists.map((artist) => artist.name.toLowerCase().trim())
  );

  const seedNames = [
    ...new Set([
      ...library.recentlyPlayed.map((t) => t.artist),
      ...library.artists.map((a) => a.name),
      ...library.tracks.map((t) => t.artist),
    ]),
  ]
    .map((n) => (n || "").replace(/\s*-\s*Topic$/i, "").trim())
    .filter(Boolean)
    .slice(0, 4);

  const seen = new Set<string>(savedNames);
  const artists: MusicArtist[] = [];

  if (seedNames.length > 0) {
    const relatedLists = await Promise.all(
      seedNames.map((seed) =>
        getDeezerRelatedArtists(seed, 8).catch(() => [])
      )
    );
    for (const list of relatedLists) {
      for (const artist of list) {
        const key = artist.name.toLowerCase().trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        artists.push(artist);
      }
    }
  }

  const personalized = seedNames.length > 0 && artists.length > 0;

  if (artists.length < 18) {
    const chart = await getDeezerChartArtists(24).catch(() => []);
    for (const artist of chart) {
      const key = artist.name.toLowerCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      artists.push(artist);
      if (artists.length >= 24) break;
    }
  }

  return {
    artists: artists.slice(0, 24),
    seedCount: personalized ? seedNames.length : 0,
    googleSignalsUsed: false,
  };
}
