import type { ShopAssets } from "@types";
import { getGameIdentityKey } from "../../helpers";

export const HOME_HERO_ADD_TO_LIBRARY_ID = "home-hero-add-to-library";
export const HOME_HERO_OPEN_GAME_PAGE_ID = "home-hero-open-game-page";
export const HOME_HERO_DOWNLOAD_ID = "home-hero-download";
export const HOME_HERO_ACTIONS_REGION_ID = "home-hero-actions";
export const HOME_PAGE_REGION_ID = "home-page";

export const HOME_TRENDING_GAMES_CAROUSEL_REGION_ID =
  "home-trending-games-carousel";
export const HOME_WEEKLY_GAMES_CAROUSEL_REGION_ID =
  "home-weekly-games-carousel";
export const HOME_STEAM_FEATURED_REGION_ID = "home-steam-featured-carousel";
export const HOME_EPIC_FREE_REGION_ID = "home-epic-free-carousel";
export const HOME_STEAM_NEW_RELEASES_REGION_ID =
  "home-steam-new-releases-carousel";
export const HOME_STEAM_TOP_SELLERS_REGION_ID =
  "home-steam-top-sellers-carousel";
export const HOME_STEAM_COMING_SOON_REGION_ID =
  "home-steam-coming-soon-carousel";
export const HOME_DODI_REPACKS_REGION_ID = "home-dodi-repacks-carousel";
export const HOME_SKIDROW_TRENDING_REGION_ID = "home-skidrow-trending-carousel";

export function getHomeTrendingGameItemId(
  game: Pick<ShopAssets, "shop" | "objectId">
) {
  return `home-trending-game-${getGameIdentityKey(game, { separator: "-" })}`;
}

export function getHomeWeeklyGameItemId(
  game: Pick<ShopAssets, "shop" | "objectId">
) {
  return `home-weekly-game-${getGameIdentityKey(game, { separator: "-" })}`;
}

export function getHomeFeedGameItemId(
  feedKey: string,
  game: Pick<ShopAssets, "shop" | "objectId">
) {
  return `home-${feedKey}-${getGameIdentityKey(game, { separator: "-" })}`;
}
