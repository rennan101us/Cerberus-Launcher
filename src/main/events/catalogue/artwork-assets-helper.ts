import type {
  CatalogueGameIdentity,
  GameShop,
  ShopAssets,
} from "@types";
import {
  gamesArtworkSelectionSublevel,
  gamesShopAssetsSublevel,
  levelKeys,
} from "@main/level";
import { composeAssetsWithArtwork } from "@shared";
import { resolveEpicDefaultArtwork } from "@main/services/game-artwork";

export const applyArtworkToAssets = async (
  shop: GameShop,
  objectId: string,
  assets: ShopAssets | null,
  artworkIdentity?: CatalogueGameIdentity
): Promise<ShopAssets | null> => {
  if (!assets) return assets;
  if (shop === "epic") {
    const key = levelKeys.game(shop, objectId);
    assets = await resolveEpicDefaultArtwork(
      assets,
      await gamesShopAssetsSublevel.get(key)
    );
    await gamesShopAssetsSublevel.put(key, {
      ...assets,
      updatedAt: Date.now(),
    });
  }

  const selectedIdentity = artworkIdentity ?? { shop, objectId };
  const selection = await gamesArtworkSelectionSublevel.get(
    levelKeys.game(selectedIdentity.shop, selectedIdentity.objectId)
  );

  return composeAssetsWithArtwork(assets, selection);
};
