import axios from "axios";

export interface ResolvedSteamStoreAssets {
  verticalCoverUrl: string | null;
  landscapeCoverUrl: string | null;
  heroUrl: string | null;
}

interface StoreBrowseItem {
  appid?: number;
  assets?: {
    asset_url_format?: string;
    library_capsule_2x?: string;
    library_capsule?: string;
    header?: string;
    main_capsule?: string;
    library_hero?: string;
  };
}

function buildAssetUrl(
  format: string | undefined,
  filename: string | undefined
): string | null {
  if (!format || !filename) return null;
  const path = format.replace("${FILENAME}", filename).replace(/^\/+/, "");
  return `https://shared.fastly.steamstatic.com/store_item_assets/${path}`;
}

/**
 * Fetches hashed Steam Store assets (including 2025/2026 vertical library_capsule_2x)
 * in a single batched IStoreBrowseService request.
 */
export async function fetchSteamBatchAssets(
  appIds: Array<string | number>
): Promise<Map<string, ResolvedSteamStoreAssets>> {
  const result = new Map<string, ResolvedSteamStoreAssets>();
  const numericIds = Array.from(
    new Set(
      appIds
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id) && id > 0)
    )
  );

  if (numericIds.length === 0) return result;

  try {
    const inputJson = JSON.stringify({
      ids: numericIds.map((appid) => ({ appid })),
      context: { language: "english", country_code: "US" },
      data_request: { include_assets: true },
    });

    const response = await axios.get(
      `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(inputJson)}`,
      { timeout: 8000 }
    );

    const storeItems: StoreBrowseItem[] =
      response.data?.response?.store_items ?? [];

    for (const item of storeItems) {
      if (!item?.appid || !item.assets) continue;
      const fmt = item.assets.asset_url_format;
      const verticalCoverUrl =
        buildAssetUrl(fmt, item.assets.library_capsule_2x) ??
        buildAssetUrl(fmt, item.assets.library_capsule);
      const landscapeCoverUrl =
        buildAssetUrl(fmt, item.assets.header) ??
        buildAssetUrl(fmt, item.assets.main_capsule);
      const heroUrl =
        buildAssetUrl(fmt, item.assets.library_hero) ?? landscapeCoverUrl;

      result.set(String(item.appid), {
        verticalCoverUrl,
        landscapeCoverUrl,
        heroUrl,
      });
    }
  } catch {
    // Fallback to unhashed URLs if IStoreBrowseService is unavailable
  }

  return result;
}
