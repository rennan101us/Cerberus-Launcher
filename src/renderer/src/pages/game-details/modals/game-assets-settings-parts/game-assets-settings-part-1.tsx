import type { Game, CatalogueGameIdentity, LibraryGame, ShopDetailsWithAssets } from "@types";

export type AssetType = "icon" | "logo" | "hero" | "grid";

export const ASSET_OUTPUT_SIZE: Record<AssetType, { width: number; height: number }> =
  {
    icon: { width: 256, height: 256 },
    logo: { width: 640, height: 360 },
    hero: { width: 1920, height: 620 },
    grid: { width: 600, height: 900 },
  };

export const ASSET_PREVIEW_FRAME_SIZE: Record<
  AssetType,
  { width: number; height: number }
> = {
  icon: { width: 170, height: 170 },
  logo: { width: 302.22, height: 170 },
  hero: { width: 526.45, height: 170 },
  grid: { width: 113.33, height: 170 },
};

export interface ElectronFile extends File {
  path?: string;
}

export interface GameWithOriginalAssets extends Game {
  originalIconPath?: string;
  originalLogoPath?: string;
  originalHeroPath?: string;
}

export interface LibraryGameWithCustomOriginalAssets extends LibraryGame {
  customOriginalIconPath?: string;
  customOriginalLogoPath?: string;
  customOriginalHeroPath?: string;
  customOriginalCoverPath?: string;
}

export interface AssetPaths {
  icon: string;
  logo: string;
  hero: string;
  grid: string;
}

export interface AssetUrls {
  icon: string | null;
  logo: string | null;
  hero: string | null;
  grid: string | null;
}

export interface RemovedAssets {
  icon: boolean;
  logo: boolean;
  hero: boolean;
  grid: boolean;
}

export interface PendingAssetCrop {
  assetType: AssetType;
  sourcePath: string;
  displayPath: string;
  cleanupSource: boolean;
  artworkId?: number;
}

export interface PendingArtworkSelection {
  assetType: AssetType;
  artworkId: number | null;
}

export interface TabIndicatorPosition {
  x: number;
  width: number;
}

export const VALID_IMAGE_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/apng",
  "image/gif",
  "image/webp",
] as const;

export const IMAGE_EXTENSIONS = [
  "jpg",
  "jpeg",
  "jfif",
  "png",
  "apng",
  "gif",
  "webp",
] as const;

export const INITIAL_ASSET_PATHS: AssetPaths = {
  icon: "",
  logo: "",
  hero: "",
  grid: "",
};

export const INITIAL_REMOVED_ASSETS: RemovedAssets = {
  icon: false,
  logo: false,
  hero: false,
  grid: false,
};

export const INITIAL_ASSET_URLS: AssetUrls = {
  icon: null,
  logo: null,
  hero: null,
  grid: null,
};

export const preloadImage = (url: string) =>
  new Promise<void>((resolve) => {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () => resolve();
    image.src = url;
  });

export const getCustomAssetUrl = (
  removed: boolean,
  assetPath: string,
  currentUrl: string | null | undefined
) => {
  if (removed) return null;
  if (assetPath) return `local:${assetPath}`;

  return currentUrl;
};

export const getGameCustomAssetUrl = (
  game: LibraryGame,
  assetType: AssetType
): string | null | undefined => {
  const isCustomGame = game.shop === "custom";

  if (assetType === "icon") {
    return isCustomGame ? game.iconUrl : game.customIconUrl;
  }

  if (assetType === "logo") {
    return isCustomGame ? game.logoImageUrl : game.customLogoImageUrl;
  }

  if (assetType === "hero") {
    return isCustomGame ? game.libraryHeroImageUrl : game.customHeroImageUrl;
  }

  return game.customCoverImageUrl;
};

export interface GameAssetsSettingsProps {
  game: LibraryGame;
  catalogueGame?: CatalogueGameIdentity;
  shopDetails: ShopDetailsWithAssets | null;
  onGameUpdated: () => Promise<void> | void;
}
