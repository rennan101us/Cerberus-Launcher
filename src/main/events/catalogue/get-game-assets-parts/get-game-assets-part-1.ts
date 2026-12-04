import type { ShopAssets } from "@types";
import { gamesArtworkSelectionSublevel } from "@main/level";
import { composeAssetsWithArtwork } from "@shared";

export const LOCAL_CACHE_EXPIRATION = 1000 * 60 * 60 * 8;

export const applyArtworkSelection = async <T extends ShopAssets | null>(
  gameKey: string,
  assets: T
): Promise<T> => {
  if (!assets) return assets;

  const selection = await gamesArtworkSelectionSublevel.get(gameKey);

  return composeAssetsWithArtwork(assets, selection);
};
