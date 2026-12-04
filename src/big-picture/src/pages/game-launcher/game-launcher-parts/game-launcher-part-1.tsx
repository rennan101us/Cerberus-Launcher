import type { Game, GameLauncherStatus, GameShop, ShopAssets } from "@types";

export type PreflightStatus =
  | "idle"
  | "checking"
  | "downloading"
  | "installing"
  | "complete"
  | "error";

export type AchievementsExportStatus = GameLauncherStatus | "idle";

export const getCoverImageSource = (
  shop: GameShop,
  objectId: string | null,
  game: Game | null,
  gameAssets: ShopAssets | null
) => {
  const normalizeImageUrl = (url?: string | null) =>
    url?.replaceAll("\\", "/").trim() || "";

  const fallbackSteamCoverImage =
    shop === "steam" && objectId
      ? `https://shared.steamstatic.com/store_item_assets/steam/apps/${objectId}/library_600x900_2x.jpg`
      : "";

  const coverImageSource =
    normalizeImageUrl(game?.customCoverImageUrl) ||
    normalizeImageUrl(gameAssets?.coverImageUrl) ||
    normalizeImageUrl(gameAssets?.libraryImageUrl) ||
    normalizeImageUrl(game?.customIconUrl) ||
    normalizeImageUrl(game?.iconUrl ?? gameAssets?.iconUrl) ||
    fallbackSteamCoverImage;

  return coverImageSource;
};
