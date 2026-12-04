import type {
  MusicArtistRecommendations,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";

export function collectRecommendedArtists(
  tracks: MusicTrack[],
  saved: string[] = []
): MusicArtistRecommendations["artists"] {
  const seen = new Set(saved.map((name) => name.toLowerCase().trim()));
  return tracks
    .flatMap((track) => {
      const name = track.artist.replace(/\s*-\s*Topic$/i, "").trim();
      const key = name.toLowerCase();
      if (
        !name ||
        seen.has(key) ||
        /^(youtube music|various artists|unknown)$/i.test(name) ||
        /(records|recordings|vevo)$/i.test(name)
      )
        return [];
      seen.add(key);
      return [
        {
          id: track.artistId || `artist-${key.replace(/[^a-z0-9]+/g, "-")}`,
          name,
          artworkUrl: track.artworkUrl,
        },
      ];
    })
    .slice(0, 24);
}
