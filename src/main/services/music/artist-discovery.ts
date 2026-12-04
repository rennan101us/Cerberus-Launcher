import type { MusicArtist } from "../../../types/ipc/music.ipc.types";
import { catalogueRequest, type CatalogueRequest } from "./catalogue-client.js";

const normalized = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export async function verifyDiscoveryArtists(
  candidates: MusicArtist[],
  request: CatalogueRequest = catalogueRequest
): Promise<MusicArtist[]> {
  const unknown = candidates.filter(
    (artist) => !/^(apple|mb)-artist:/.test(artist.id)
  );
  if (!unknown.length) return candidates;
  const query = unknown
    .map((artist) => `artist:"${artist.name.replace(/["\\]/g, " ")}"`)
    .join(" OR ");
  const data = await request("artist", { query, limit: "100" });
  const found = (data.artists ?? []) as Array<{ id: string; name: string }>;
  return candidates.flatMap((artist) => {
    if (/^(apple|mb)-artist:/.test(artist.id)) return [artist];
    const matches = found.filter(
      (candidate) => normalized(candidate.name) === normalized(artist.name)
    );
    return matches.length === 1
      ? [{ ...artist, id: `mb-artist:${matches[0].id}`, name: matches[0].name }]
      : [];
  });
}

export async function getPublicChartArtists(
  fetcher: typeof fetch = fetch
): Promise<MusicArtist[]> {
  const response = await fetcher(
    "https://rss.marketingtools.apple.com/api/v2/br/music/most-played/50/albums.json",
    {
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!response.ok)
    throw new Error("Não foi possível consultar o catálogo público agora.");
  const data = (await response.json()) as {
    feed?: {
      results?: Array<{
        artistId?: string;
        artistName?: string;
        artworkUrl100?: string;
      }>;
    };
  };
  const seen = new Set<string>();
  return (data.feed?.results ?? []).flatMap((row) => {
    if (!row.artistId || !row.artistName || seen.has(row.artistId)) return [];
    seen.add(row.artistId);
    return [
      {
        id: `apple-artist:${row.artistId}`,
        name: row.artistName,
        artworkUrl: row.artworkUrl100 ?? "",
      },
    ];
  });
}
