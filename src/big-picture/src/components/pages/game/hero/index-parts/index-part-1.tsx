import type { LibraryGame, ShopDetailsWithAssets } from "@types";
import type { GamePageDownloadStep } from "@renderer/hooks/use-finished-download-step";
import { FocusOverrideTarget } from "src/big-picture/src/services/navigation.service";
import { BIG_PICTURE_SIDEBAR_ITEM_IDS } from "../../../../../layout";
import { GAME_HERO_DOWNLOAD_OPTIONS_ID, GAME_HERO_OPEN_CLOUD_SAVE_ID, GAME_HERO_OPEN_SETTINGS_ID, GAME_HERO_PRIMARY_ACTION_ID } from "../../navigation";

export interface HeroProps {
  shopDetails: ShopDetailsWithAssets;
  game: LibraryGame | null;
  downloadGame?: LibraryGame | null;
  isGameRunning: boolean;
  isFavorite: boolean;
  toggleFavorite: () => void;
  isBacklog?: boolean;
  toggleBacklog?: () => void;
  onPlay: () => void;
  onDownload: () => void;
  onPortGame?: () => void;
  installStep?: GamePageDownloadStep | null;
  installerProgress?: number | null;
  onInstall: () => void;
  onExtract: () => void;
  onSelectExecutable: () => void;
  onAddToLibrary: () => void;
  onOpenDownloadOptions: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
  isAddingToLibrary: boolean;
  canAddToLibrary: boolean;
  achievementsCount?: { unlocked: number; total: number } | null;
  metacriticScore?: number | null;
  onOpenAchievements?: () => void;
  downNavigationTarget?: FocusOverrideTarget;
  sidebarEntryTarget?: FocusOverrideTarget;
}

export function getFavoriteLeftTargetId(
  shouldShowCloudSaveButton: boolean,
  shouldShowFavoriteButton: boolean,
  shouldShowCatalogActions: boolean,
  hasPrimaryAction: boolean
): string {
  if (shouldShowCloudSaveButton) return GAME_HERO_OPEN_CLOUD_SAVE_ID;
  if (shouldShowFavoriteButton) return GAME_HERO_OPEN_SETTINGS_ID;
  if (shouldShowCatalogActions && hasPrimaryAction)
    return GAME_HERO_DOWNLOAD_OPTIONS_ID;
  if (hasPrimaryAction) return GAME_HERO_PRIMARY_ACTION_ID;
  return BIG_PICTURE_SIDEBAR_ITEM_IDS.home;
}

export function getSettingsLeftTargetId(
  shouldShowCatalogActions: boolean,
  hasPrimaryAction: boolean
): string {
  if (shouldShowCatalogActions) return GAME_HERO_DOWNLOAD_OPTIONS_ID;
  if (hasPrimaryAction) return GAME_HERO_PRIMARY_ACTION_ID;
  return BIG_PICTURE_SIDEBAR_ITEM_IDS.home;
}
