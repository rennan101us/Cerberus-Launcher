import { useState } from "react";
import Skeleton from "react-loading-skeleton";
import { getArtworkDisplaySource } from "@renderer/hooks";
import type { ArtworkAssetType, ArtworkItem, LibraryGame, CatalogueGameIdentity } from "@types";

export const GAP = 8;

export const SCROLL_END_PADDING = 20;

export const SCROLLBAR_MIN_THUMB_SIZE = 24;

export const SCROLL_STEP = 40;

export const GRID_CONFIG: Record<
  ArtworkAssetType,
  { minColumnWidth: number; aspectRatio: number; maxColumns?: number }
> = {
  icon: { minColumnWidth: 72, aspectRatio: 1 },
  grid: { minColumnWidth: 110, aspectRatio: 1.5, maxColumns: 4 },
  hero: { minColumnWidth: 220, aspectRatio: 0.3229 },
  logo: { minColumnWidth: 140, aspectRatio: 0.5625 },
};

export const INITIAL_SKELETON_COUNT: Record<ArtworkAssetType, number> = {
  icon: 28,
  grid: 12,
  hero: 8,
  logo: 12,
};

export const MORE_SKELETON_COUNT = 4;

export interface ArtworkTileProps {
  item: ArtworkItem;
  assetType: ArtworkAssetType;
  isActive: boolean;
  isBusy: boolean;
  isPending: boolean;
  isMediaSettled: boolean;
  onPick: (item: ArtworkItem) => Promise<void>;
  onMediaSettled: (artworkId: number) => void;
}

export function ArtworkTile({
  item,
  assetType,
  isActive,
  isBusy,
  isPending,
  isMediaSettled,
  onPick,
  onMediaSettled,
}: Readonly<ArtworkTileProps>) {
  const display = getArtworkDisplaySource(item);
  const [hasMediaFailed, setHasMediaFailed] = useState(false);

  const handleMediaLoaded = () => {
    onMediaSettled(item.id);
  };

  const handleMediaError = () => {
    setHasMediaFailed(true);
    onMediaSettled(item.id);
  };

  let media: React.ReactNode = null;

  if (!hasMediaFailed) {
    media = display.isVideo ? (
      <video
        className={isMediaSettled ? "game-artwork__media--loaded" : ""}
        src={display.src}
        autoPlay
        loop
        muted
        playsInline
        disablePictureInPicture
        preload="auto"
        onLoadedData={handleMediaLoaded}
        onError={handleMediaError}
      />
    ) : (
      <img
        className={isMediaSettled ? "game-artwork__media--loaded" : ""}
        src={display.src}
        alt=""
        loading="eager"
        decoding="async"
        onLoad={handleMediaLoaded}
        onError={handleMediaError}
      />
    );
  }

  return (
    <button
      type="button"
      className={`game-artwork__item game-artwork__item--${assetType} ${
        isActive ? "game-artwork__item--active" : ""
      }`}
      onClick={() => {
        onPick(item).catch(() => {});
      }}
      disabled={isBusy || !isMediaSettled || hasMediaFailed}
    >
      {media}
      {!isMediaSettled && (
        <Skeleton
          containerClassName="game-artwork__skeleton"
          height="100%"
          width="100%"
        />
      )}
      {isPending && (
        <span className="game-artwork__item-spinner" aria-hidden="true" />
      )}
    </button>
  );
}

export interface GameArtworkPickerProps {
  game: LibraryGame;
  lookupIdentity?: CatalogueGameIdentity;
  assetType: ArtworkAssetType;
  onChanged: () => Promise<void> | void;
  onSelectArtwork: (artwork: {
    artworkUrl: string;
    artworkId: number;
  }) => Promise<boolean>;
  selectionVersion?: number;
  disabled?: boolean;
}

export interface ArtworkScrollbarProps {
  scrollRef: React.RefObject<HTMLDivElement>;
  contentRef: React.RefObject<HTMLDivElement>;
  scrollId: string;
  label: string;
}

export interface ScrollbarMetrics {
  isVisible: boolean;
  scrollRange: number;
  scrollTop: number;
  thumbHeight: number;
  thumbTop: number;
  thumbTravel: number;
}

export const INITIAL_SCROLLBAR_METRICS: ScrollbarMetrics = {
  isVisible: false,
  scrollRange: 0,
  scrollTop: 0,
  thumbHeight: 0,
  thumbTop: 0,
  thumbTravel: 0,
};
