import type { HydraApiAuthContext } from "../../hydra-auth-context";
import type { ArtworkAssetType, Game, LibraryCatalogueMetadata, GameArtworkSelection, SelectedArtwork, ShopAssets } from "@types";
import { HydraApi, type HydraApiOptions } from "../../hydra-api";
import { saveSteamGridDbArtwork } from "../../game-artwork-cloud";
import { gamesArtworkSelectionSublevel, markArtworkSelectionSynced } from "@main/level";
import { CUSTOM_ASSET_FIELD_BY_TYPE, reconcileRemoteArtworkSelection } from "../reconcile-remote-artwork-selection";
import type { CustomArtworkUrls } from "../reconcile-remote-artwork-selection";
import { resolveLibraryIsDeleted, resolveLibrarySource } from "../resolve-library-source";
import { mergeLocalAndRemotePlayTime, mergeLibraryCatalogueMetadata } from "@shared";
import { mergePersistedAchievementTotals } from "../../achievements/achievement-memory-store";
import { fetchRemoteProfileGames as fetchProfileGames } from "../fetch-remote-profile-games";

export type ProfileGame = {
  id: string;
  createdAt?: string | null;
  collectionIds?: string[];
  collectionId?: string | null;
  collectionPositions?: Record<string, number>;
  lastTimePlayed: Date | null;
  playTimeInMilliseconds: number;
  playTimeInSeconds?: number;
  runtimeByPlatform?: { hydra?: number; epic?: number; steam?: number } | null;
  hasManuallyUpdatedPlaytime: boolean;
  isFavorite?: boolean;
  isHiddenFromOthers?: boolean;
  isConcealed?: boolean;
  isPinned?: boolean;
  achievementCount: number;
  unlockedAchievementCount: number;
  platform?: string | null;
  source?: string | null;
  hasActiveSteamImport?: boolean;
  hasActiveEpicImport?: boolean;
  customLibraryImageUrl?: string | null;
  customLibraryHeroImageUrl?: string | null;
  customLogoImageUrl?: string | null;
  customIconUrl?: string | null;
} & ShopAssets &
  LibraryCatalogueMetadata;

export const reconcileCustomAsset = (
  localValue: string | null | undefined,
  remoteValue: string | null | undefined
): string | null | undefined => {
  if (remoteValue === undefined) return localValue;
  if (typeof localValue === "string" && localValue.startsWith("local:")) {
    return localValue;
  }
  return remoteValue;
};

export const getRemoteCustomAssets = (game: ProfileGame): CustomArtworkUrls => ({
  customIconUrl: game.customIconUrl,
  customLogoImageUrl: game.customLogoImageUrl,
  customHeroImageUrl: game.customLibraryHeroImageUrl,
  customCoverImageUrl: game.customLibraryImageUrl,
});

export const uploadUnsyncedArtworkSelection = async (
  gameKey: string,
  selection: GameArtworkSelection,
  localGame: Game | undefined,
  remoteAssets: CustomArtworkUrls
) => {
  const entries = Object.entries(selection.selected) as Array<
    [ArtworkAssetType, SelectedArtwork]
  >;

  for (const [type, selected] of entries) {
    if (selected.syncedAt) continue;

    const field = CUSTOM_ASSET_FIELD_BY_TYPE[type];
    if (localGame?.[field]?.startsWith("local:")) continue;
    if (remoteAssets[field] === selected.url) continue;

    const synced = await saveSteamGridDbArtwork(
      selection.shop,
      selection.objectId,
      type,
      selected.url
    );

    if (synced) {
      await markArtworkSelectionSynced(gameKey, type, selected.url);
    }
  }
};

export const syncArtworkSelectionWithRemote = async (
  gameKey: string,
  selection: GameArtworkSelection,
  localGame: Game | undefined,
  remoteGame: ProfileGame
) => {
  const remoteAssets = getRemoteCustomAssets(remoteGame);
  const { selected, changed } = reconcileRemoteArtworkSelection(
    selection.selected,
    localGame ?? {},
    remoteAssets
  );

  let current = selection;

  if (changed) {
    if (!Object.keys(selected).length) {
      await gamesArtworkSelectionSublevel.del(gameKey);
      return;
    }

    current = { ...selection, selected, updatedAt: Date.now() };
    await gamesArtworkSelectionSublevel.put(gameKey, current);
  }

  await uploadUnsyncedArtworkSelection(
    gameKey,
    current,
    localGame,
    remoteAssets
  );
};

export interface CollectionSource {
  collectionIds?: string[];
  collectionId?: string | null;
}

export const getCollectionIds = (source: CollectionSource | null | undefined) => {
  if (!source) return [];
  if (Array.isArray(source.collectionIds)) return source.collectionIds;
  if (source.collectionId) return [source.collectionId];
  return [];
};

export const getLatestLastTimePlayed = (
  localGame: Game,
  remoteGame: ProfileGame
): Date | null => {
  if (localGame.lastTimePlayed == null) return remoteGame.lastTimePlayed;
  if (
    remoteGame.lastTimePlayed &&
    new Date(remoteGame.lastTimePlayed) > new Date(localGame.lastTimePlayed)
  ) {
    return remoteGame.lastTimePlayed;
  }

  return localGame.lastTimePlayed;
};

export const getRemoteCoverImageUrl = (game: ProfileGame): string | null => {
  if (game.coverImageUrl) return game.coverImageUrl;
  const identity = game.catalogueGame ?? game;
  if (identity.shop !== "steam") return null;

  return `https://shared.steamstatic.com/store_item_assets/steam/apps/${identity.objectId}/library_600x900_2x.jpg`;
};

export const MERGE_WRITE_CHUNK_SIZE = 250;

export const TARGETED_MERGE_CONCURRENCY = 10;

export type RemoteGamesMergeProgress = (
  processed: number,
  total: number
) => void;

export const fetchRemoteGames = (
  context?: HydraApiAuthContext | null,
  networkOptions: Pick<HydraApiOptions, "signal" | "timeout"> = {}
): Promise<ProfileGame[]> =>
  fetchProfileGames((path, params) =>
    HydraApi.get<ProfileGame[]>(path, params, {
      ...networkOptions,
      logResponseBody: false,
      ...(context ? { authContext: context } : {}),
    })
  );

export const fetchRemoteProfileGames = fetchRemoteGames;

export const mergeExistingGame = (
  localGame: Game,
  remoteGame: ProfileGame,
  collectionIds: string[],
  remoteAddedToLibraryAt: Date | null,
  canReconcileCustomArtwork: boolean
): Game => ({
  ...localGame,
  ...mergeLibraryCatalogueMetadata(localGame, remoteGame),
  ...(remoteGame.catalogueGame && {
    title: remoteGame.title,
    iconUrl: remoteGame.iconUrl,
    libraryHeroImageUrl: remoteGame.libraryHeroImageUrl,
    logoImageUrl: remoteGame.logoImageUrl,
  }),
  remoteId:
    localGame.source === "hydra" &&
    localGame.remoteId === null &&
    remoteGame.source === "epic"
      ? null
      : remoteGame.id,
  addedToLibraryAt: localGame.addedToLibraryAt ?? remoteAddedToLibraryAt,
  lastTimePlayed: getLatestLastTimePlayed(localGame, remoteGame),
  ...mergeLocalAndRemotePlayTime(localGame, remoteGame),
  favorite: remoteGame.isFavorite ?? localGame.favorite,
  isHiddenFromOthers:
    remoteGame.isHiddenFromOthers ?? localGame.isHiddenFromOthers,
  isConcealed: remoteGame.isConcealed ?? localGame.isConcealed ?? false,
  isPinned: remoteGame.isPinned ?? localGame.isPinned,
  collectionIds,
  ...mergePersistedAchievementTotals(
    remoteGame.shop,
    remoteGame.objectId,
    localGame,
    remoteGame
  ),
  platform: remoteGame.platform ?? localGame.platform,
  source: resolveLibrarySource(localGame.source, remoteGame.source),
  hasActiveSteamImport: remoteGame.hasActiveSteamImport === true,
  hasActiveEpicImport:
    remoteGame.hasActiveEpicImport ?? localGame.hasActiveEpicImport ?? false,
  isDeleted: resolveLibraryIsDeleted(
    localGame.isDeleted,
    remoteGame.source,
    remoteGame.hasActiveSteamImport === true,
    remoteGame.hasActiveEpicImport === true
  ),
  ...(canReconcileCustomArtwork
    ? {
        customIconUrl: reconcileCustomAsset(
          localGame.customIconUrl,
          remoteGame.customIconUrl
        ),
        customLogoImageUrl: reconcileCustomAsset(
          localGame.customLogoImageUrl,
          remoteGame.customLogoImageUrl
        ),
        customHeroImageUrl: reconcileCustomAsset(
          localGame.customHeroImageUrl,
          remoteGame.customLibraryHeroImageUrl
        ),
        customCoverImageUrl: reconcileCustomAsset(
          localGame.customCoverImageUrl,
          remoteGame.customLibraryImageUrl
        ),
      }
    : {}),
});
