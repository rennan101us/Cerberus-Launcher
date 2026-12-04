import { libraryWriteQueue, getHydraPlaytimeRevision } from "../library-write-queue";
import type { HydraApiAuthContext } from "../../hydra-auth-context";
import type { Game, ShopAssets } from "@types";
import { db, gamesArtworkSelectionSublevel, gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { keepNewerLocalCollectionOrders } from "../merge-imported-profile-game";
import { resolveLibrarySource } from "../resolve-library-source";
import { mergeLocalAndRemotePlayTime, mergeLibraryCatalogueMetadata, pickLibraryCollectionPositions, preserveEpicDefaultArtwork } from "@shared";
import { mergePersistedAchievementTotals } from "../../achievements/achievement-memory-store";
import { UnlockedAchievementsCache } from "../../achievements/unlocked-achievements-cache";
import { trackAchievementBatchGame } from "../../achievements/achievement-batch-games";
import { getRemoteCoverImageUrl, getCollectionIds, mergeExistingGame, syncArtworkSelectionWithRemote } from "./merge-with-remote-games-part-1";
import type { ProfileGame } from "./merge-with-remote-games-part-1";

export const createLocalGame = (
  remoteGame: ProfileGame,
  collectionIds: string[],
  addedToLibraryAt: Date | null
): Game => ({
  ...mergeLibraryCatalogueMetadata(undefined, remoteGame),
  objectId: remoteGame.objectId,
  title: remoteGame.title,
  remoteId: remoteGame.id,
  shop: remoteGame.shop,
  iconUrl: remoteGame.iconUrl,
  libraryHeroImageUrl: remoteGame.libraryHeroImageUrl,
  logoImageUrl: remoteGame.logoImageUrl,
  addedToLibraryAt,
  lastTimePlayed: remoteGame.lastTimePlayed,
  ...mergeLocalAndRemotePlayTime({ playTimeInMilliseconds: 0 }, remoteGame),
  hasManuallyUpdatedPlaytime: remoteGame.hasManuallyUpdatedPlaytime,
  isDeleted: false,
  favorite: remoteGame.isFavorite ?? false,
  isHiddenFromOthers: remoteGame.isHiddenFromOthers ?? false,
  isConcealed: remoteGame.isConcealed ?? false,
  isPinned: remoteGame.isPinned ?? false,
  collectionIds,
  ...mergePersistedAchievementTotals(
    remoteGame.shop,
    remoteGame.objectId,
    {},
    remoteGame
  ),
  platform: remoteGame.platform ?? null,
  source: resolveLibrarySource(undefined, remoteGame.source),
  hasActiveSteamImport: remoteGame.hasActiveSteamImport === true,
  hasActiveEpicImport: remoteGame.hasActiveEpicImport === true,
  customIconUrl: remoteGame.customIconUrl ?? null,
  customLogoImageUrl: remoteGame.customLogoImageUrl ?? null,
  customHeroImageUrl: remoteGame.customLibraryHeroImageUrl ?? null,
  customCoverImageUrl: remoteGame.customLibraryImageUrl ?? null,
});

export const buildRemoteGameShopAssets = (
  remoteGame: ProfileGame,
  localGame: Game | undefined,
  localShopAssets: ShopAssets | undefined
) => {
  const assets = {
    updatedAt: Date.now(),
    ...localShopAssets,
    shop: remoteGame.shop,
    objectId: remoteGame.objectId,
    title: remoteGame.catalogueGame
      ? remoteGame.title
      : localGame?.title || remoteGame.title,
    coverImageUrl: getRemoteCoverImageUrl(remoteGame),
    libraryHeroImageUrl: remoteGame.libraryHeroImageUrl,
    libraryImageUrl: remoteGame.libraryImageUrl,
    logoImageUrl: remoteGame.logoImageUrl,
    iconUrl: remoteGame.iconUrl,
    logoPosition: remoteGame.logoPosition,
    downloadSources: remoteGame.downloadSources,
    images: { ...localShopAssets?.images, ...remoteGame.images },
  };
  return (remoteGame.catalogueGame ?? localGame?.catalogueGame)?.shop ===
    "steam"
    ? assets
    : preserveEpicDefaultArtwork(assets, localShopAssets);
};

export const buildMergedGame = (
  remoteGame: ProfileGame,
  localGame: Game | undefined,
  canReconcileCustomArtwork: boolean
): Game => {
  const hasRemoteCollectionField =
    Array.isArray(remoteGame.collectionIds) ||
    Object.hasOwn(remoteGame, "collectionId");
  const collectionIds = hasRemoteCollectionField
    ? getCollectionIds(remoteGame)
    : getCollectionIds(localGame);
  const collectionPositions = pickLibraryCollectionPositions(
    Object.hasOwn(remoteGame, "collectionPositions")
      ? remoteGame.collectionPositions
      : localGame?.collectionPositions,
    collectionIds
  );
  const remoteAddedToLibraryAt = remoteGame.createdAt
    ? new Date(remoteGame.createdAt)
    : null;

  const mergedGame = localGame
    ? mergeExistingGame(
        localGame,
        remoteGame,
        collectionIds,
        remoteAddedToLibraryAt,
        canReconcileCustomArtwork
      )
    : createLocalGame(remoteGame, collectionIds, remoteAddedToLibraryAt);

  return { ...mergedGame, collectionPositions };
};

export const mergeRemoteGamesChunk = async (
  remoteGames: ProfileGame[],
  canReconcileCustomArtwork: boolean,
  context: HydraApiAuthContext | null,
  epicConnectionId: string | undefined,
  hydraRevision: number,
  collectionOrderRevision: number,
  current: () => boolean
) => {
  let achievementTotalsChanged = false;
  const { gameKeys, localGames, artworkSelections } =
    await libraryWriteQueue.run(async () => {
      const gameKeys = remoteGames.map((game) =>
        levelKeys.game(game.shop, game.objectId)
      );
      const [localGames, localShopAssets, artworkSelections] =
        await Promise.all([
          gamesSublevel.getMany(gameKeys),
          gamesShopAssetsSublevel.getMany(gameKeys),
          canReconcileCustomArtwork
            ? gamesArtworkSelectionSublevel.getMany(gameKeys)
            : Promise.resolve([]),
        ]);

      const batch = db.batch();

      remoteGames.forEach((remoteGame, index) => {
        const gameKey = gameKeys[index];
        const localGame = localGames[index];

        if (!localGame || localGame.isDeleted)
          trackAchievementBatchGame(gameKey);

        const merged = buildMergedGame(
          remoteGame,
          localGame,
          canReconcileCustomArtwork
        );
        if (
          merged.achievementCount !== localGame?.achievementCount ||
          merged.unlockedAchievementCount !==
            localGame?.unlockedAchievementCount
        )
          achievementTotalsChanged = true;
        if (localGame && getHydraPlaytimeRevision(gameKey) > hydraRevision) {
          merged.playTimeInMilliseconds = localGame.playTimeInMilliseconds;
          merged.hasManuallyUpdatedPlaytime =
            localGame.hasManuallyUpdatedPlaytime;
          merged.lastTimePlayed = localGame.lastTimePlayed;
        }
        if (localGame)
          merged.collectionPositions = keepNewerLocalCollectionOrders(
            merged,
            localGame,
            collectionOrderRevision
          );
        if (remoteGame.hasActiveEpicImport && context && epicConnectionId)
          merged.epicImportScope = {
            environment: context.environment,
            userId: context.userId,
            connectionId: epicConnectionId,
          };
        else if (remoteGame.hasActiveEpicImport === false)
          merged.epicImportScope = undefined;
        batch.put(gameKey, merged, { sublevel: gamesSublevel });
        const assets = buildRemoteGameShopAssets(
          remoteGame,
          localGame,
          localShopAssets[index]
        );
        batch.put(gameKey, assets, { sublevel: gamesShopAssetsSublevel });
        if (remoteGame.catalogueGame) {
          const catalogueKey = levelKeys.game(
            remoteGame.catalogueGame.shop,
            remoteGame.catalogueGame.objectId
          );
          if (catalogueKey !== gameKey) {
            batch.put(
              catalogueKey,
              {
                ...remoteGame.catalogueGame,
                updatedAt: assets.updatedAt,
                title: assets.title,
                iconUrl: assets.iconUrl,
                libraryHeroImageUrl: assets.libraryHeroImageUrl,
                libraryImageUrl: assets.libraryImageUrl,
                coverImageUrl: assets.coverImageUrl,
                logoImageUrl: assets.logoImageUrl,
                logoPosition: assets.logoPosition,
                downloadSources: assets.downloadSources,
                images: assets.images,
              },
              { sublevel: gamesShopAssetsSublevel }
            );
          }
        }
      });

      if (!current()) throw new Error("library-context-changed");
      await batch.write();
      return { gameKeys, localGames, artworkSelections };
    }, current);
  if (achievementTotalsChanged) UnlockedAchievementsCache.clear();

  for (const [index, selection] of artworkSelections.entries()) {
    if (!selection) continue;

    await syncArtworkSelectionWithRemote(
      gameKeys[index],
      selection,
      localGames[index],
      remoteGames[index]
    );
  }
};
