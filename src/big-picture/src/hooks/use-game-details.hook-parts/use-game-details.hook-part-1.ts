import type { ShopAssets, ShopDetailsWithAssets } from "@types";

export const buildFallbackShopDetails = (
  objectId: string,
  assets: ShopAssets | null
): ShopDetailsWithAssets => ({
  objectId,
  name: assets?.title ?? "",
  steam_appid: 0,
  detailed_description: "",
  about_the_game: "",
  short_description: "",
  developers: [],
  publishers: [],
  genres: [],
  supported_languages: "",
  screenshots: [],
  pc_requirements: { minimum: "", recommended: "" },
  mac_requirements: { minimum: "", recommended: "" },
  linux_requirements: { minimum: "", recommended: "" },
  release_date: { coming_soon: false, date: "" },
  content_descriptors: { ids: [] },
  assets,
});
