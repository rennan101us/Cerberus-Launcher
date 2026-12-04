import type { ChangeEvent, MutableRefObject } from "react";
import type { GameArtworkSelection, LibraryGame, ShopAssets } from "@types";
import { isVideoArtworkUrl } from "@renderer/hooks";
import { type FileFilter } from "../../../../common";
import { resolveImageSource, resolvePreferredGameAssets } from "../../../../../helpers";

export const GAME_CUSTOMIZATION_SETTINGS_PRIMARY_CONTROL_ID =
  "game-customization-settings-primary-control";

export const GAME_CUSTOMIZATION_SETTINGS_ASSET_PREVIEW_ID =
  "game-customization-settings-asset-preview";

export type AssetTab = "icon" | "logo" | "hero" | "grid";

export type AssetPreviewState = Record<
  AssetTab,
  {
    src: string;
    hasCustom: boolean;
    hasArtworkSelection: boolean;
  }
>;

export const PREVIEW_MEDIA_TIMEOUT_MS = 10_000;

export type AssetPreviewMediaElement = HTMLImageElement | HTMLVideoElement;

export interface AssetPreviewMediaProps {
  source: string;
  mediaKey: string;
  title: string;
  isLoaded: boolean;
  mediaRef: MutableRefObject<AssetPreviewMediaElement | null>;
  onSettled: () => void;
}

export function AssetPreviewMedia({
  source,
  mediaKey,
  title,
  isLoaded,
  mediaRef,
  onSettled,
}: Readonly<AssetPreviewMediaProps>) {
  if (!source) return null;

  const className = `game-customization-settings-tab__asset-preview-image${
    isLoaded
      ? " game-customization-settings-tab__asset-preview-image--loaded"
      : ""
  }`;
  const setMediaRef = (media: AssetPreviewMediaElement | null) => {
    mediaRef.current = media;
  };

  if (isVideoArtworkUrl(source)) {
    return (
      <video
        key={mediaKey}
        ref={setMediaRef}
        className={className}
        src={source}
        autoPlay
        loop
        muted
        playsInline
        disablePictureInPicture
        preload="auto"
        onLoadedData={onSettled}
        onError={onSettled}
      />
    );
  }

  return (
    <img
      key={mediaKey}
      ref={setMediaRef}
      className={className}
      src={source}
      alt={title}
      draggable={false}
      onLoad={onSettled}
      onError={onSettled}
    />
  );
}

export const ASSET_FRAME_SIZES: Record<AssetTab, { width: number; height: number }> = {
  icon: { width: 192, height: 192 },
  logo: { width: 341.33, height: 192 },
  hero: { width: 594.58, height: 192 },
  grid: { width: 128, height: 192 },
};

export interface GameCustomizationSettingsProps {
  game: LibraryGame;
  gameTitle: string;
  updatingGameTitle: boolean;
  assetPickerFilters: FileFilter[];
  onChangeGameTitle: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlurGameTitle: () => Promise<void>;
  onProcessAssetPath: (
    sourcePath: string,
    assetType: AssetTab
  ) => Promise<string | null>;
  onClearAsset: (
    assetType: AssetTab,
    clearArtworkSelection: boolean
  ) => Promise<boolean>;
  onArtworkChanged: () => Promise<void> | void;
}

export function getAssetPreviewState(
  game: LibraryGame,
  assets: ShopAssets | null,
  artworkSelection: GameArtworkSelection | null
): AssetPreviewState {
  const preferredAssets = resolvePreferredGameAssets(game, assets);
  const isCustom = game.shop === "custom";
  const selectedArtwork = artworkSelection?.selected;

  return {
    icon: {
      src: preferredAssets.iconSrc,
      hasCustom: isCustom
        ? Boolean(game.iconUrl)
        : Boolean(game.customIconUrl || selectedArtwork?.icon),
      hasArtworkSelection: Boolean(selectedArtwork?.icon),
    },
    logo: {
      src: preferredAssets.logoSrc,
      hasCustom: isCustom
        ? Boolean(game.logoImageUrl)
        : Boolean(game.customLogoImageUrl || selectedArtwork?.logo),
      hasArtworkSelection: Boolean(selectedArtwork?.logo),
    },
    hero: {
      src: resolveImageSource(preferredAssets.libraryHeroImageUrl),
      hasCustom: isCustom
        ? Boolean(game.libraryHeroImageUrl)
        : Boolean(game.customHeroImageUrl || selectedArtwork?.hero),
      hasArtworkSelection: Boolean(selectedArtwork?.hero),
    },
    grid: {
      src: resolveImageSource(preferredAssets.coverImageUrl),
      hasCustom: Boolean(game.customCoverImageUrl || selectedArtwork?.grid),
      hasArtworkSelection: Boolean(selectedArtwork?.grid),
    },
  };
}

export function getFallbackPreviewState(
  game: LibraryGame,
  assetType: AssetTab,
  assets: ShopAssets | null
): AssetPreviewState[AssetTab] {
  const isCustom = game.shop === "custom";

  if (assetType === "icon") {
    const nextGame = {
      ...game,
      [isCustom ? "iconUrl" : "customIconUrl"]: null,
    };

    return {
      src: resolvePreferredGameAssets(nextGame, assets).iconSrc,
      hasCustom: false,
      hasArtworkSelection: false,
    };
  }

  if (assetType === "logo") {
    const nextGame = {
      ...game,
      [isCustom ? "logoImageUrl" : "customLogoImageUrl"]: null,
    };

    return {
      src: resolvePreferredGameAssets(nextGame, assets).logoSrc,
      hasCustom: false,
      hasArtworkSelection: false,
    };
  }

  if (assetType === "grid") {
    const nextGame = { ...game, customCoverImageUrl: null };

    return {
      src: resolveImageSource(
        resolvePreferredGameAssets(nextGame, assets).coverImageUrl
      ),
      hasCustom: false,
      hasArtworkSelection: false,
    };
  }

  const nextGame = {
    ...game,
    [isCustom ? "libraryHeroImageUrl" : "customHeroImageUrl"]: null,
  };

  return {
    src: resolveImageSource(
      resolvePreferredGameAssets(nextGame, assets).libraryHeroImageUrl
    ),
    hasCustom: false,
    hasArtworkSelection: false,
  };
}
