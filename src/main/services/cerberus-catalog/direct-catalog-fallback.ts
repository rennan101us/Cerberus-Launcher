import type {
  CatalogGameAssets,
  CatalogGameDetails,
  CatalogSearchItem,
} from "./types.js";

const STEAM_HEADERS = { "User-Agent": "CerberusLauncher/1.0" };

export async function searchSteamDirect(
  query: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal
): Promise<CatalogSearchItem[]> {
  const normalized = query.trim();
  if (!normalized) return [];

  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(normalized)}&l=english&cc=US`;
  const res = await fetchImpl(url, { headers: STEAM_HEADERS, signal });
  if (!res.ok) {
    throw new Error(`Direct Steam search failed (${res.status})`);
  }

  const data = (await res.json()) as {
    items?: Array<{ id: number; name: string; tiny_image?: string }>;
  };

  return (data.items ?? []).map((item) => ({
    objectId: String(item.id),
    shop: "steam",
    title: item.name,
    coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/library_600x900.jpg`,
    iconUrl: item.tiny_image ?? null,
  }));
}

export async function getSteamDetailsDirect(
  objectId: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal
): Promise<CatalogGameDetails | null> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(objectId)}&l=english`;
  const res = await fetchImpl(url, { headers: STEAM_HEADERS, signal });
  if (!res.ok) {
    throw new Error(`Direct Steam details failed (${res.status})`);
  }

  const payload = (await res.json()) as Record<
    string,
    { success?: boolean; data?: Record<string, unknown> }
  >;
  const entry = payload[objectId];
  if (!entry?.success || !entry.data) return null;

  return {
    objectId,
    shop: "steam",
    title: String(entry.data.name ?? ""),
    shortDescription: String(entry.data.short_description ?? ""),
    headerImage:
      typeof entry.data.header_image === "string"
        ? entry.data.header_image
        : null,
    developers: Array.isArray(entry.data.developers)
      ? (entry.data.developers as string[])
      : [],
    publishers: Array.isArray(entry.data.publishers)
      ? (entry.data.publishers as string[])
      : [],
    releaseDate: entry.data.release_date ?? null,
    raw: entry.data,
  };
}

export function getSteamAssetsDirect(objectId: string): CatalogGameAssets {
  const base = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(objectId)}`;
  return {
    objectId,
    shop: "steam",
    coverImageUrl: `${base}/library_600x900_2x.jpg`,
    libraryHeroImageUrl: `${base}/library_hero.jpg`,
    logoImageUrl: `${base}/logo.png`,
  };
}
