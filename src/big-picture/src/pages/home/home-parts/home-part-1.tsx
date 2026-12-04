import type { ShopAssets } from "@types";

export const HOME_SECTION_ORDER = [
  "hero",
  "steam_featured",
  "steam_new_releases",
  "steam_top_sellers",
  "steam_coming_soon",
  "epic_free",
  "steam_concurrent_players",
  "steam_most_played",
  "dodi",
] as const;

export type HomeSectionId = (typeof HOME_SECTION_ORDER)[number];

export type DownloadModalGame = Pick<
  ShopAssets,
  "objectId" | "shop" | "title" | "libraryHeroImageUrl"
> & {
  downloadSources?: string[];
};

export const DEFAULT_MENU_POSITION = { x: 0, y: 0 };

export interface HomeCatalogMenuState {
  catalogGame: ShopAssets | null;
  visible: boolean;
  position: { x: number; y: number };
  restoreFocusId: string | null;
}
