import { chunk } from "lodash-es";
import { getGameAssets } from "../../catalogue/get-game-assets";
import { updateGameExecutablePath } from "@main/helpers/update-executable-path";
import { gamesSublevel, levelKeys } from "@main/level";
import { AchievementWatcherManager } from "@main/services/achievements/achievement-watcher-manager";
import { createGame } from "@main/services/library-sync";
import { logger } from "@main/services";
import type { Game } from "@types";
import { partitionMatches, installationFolderOf } from "./scan-installed-games-part-3";
import { createChoiceResolver, readLookups, nameByFolder, collectUnnamedPaths } from "./scan-installed-games-part-4";
import { DISCOVERED_GAMES_CHUNK_SIZE, normalizePath, DISCOVERED_GAMES_SHOP } from "./scan-installed-games-part-1";
import type { ScannedDirectory, CancelSignal, AmbiguousMatch, FoundGame } from "./scan-installed-games-part-1";

export const findGamesOutsideLibrary = async (
  scannedDirectories: ScannedDirectory[],
  libraryObjectIds: Set<string>,
  claimedPaths: Set<string>,
  signal: CancelSignal
) => {
  const { pathByObjectId, undecided } = partitionMatches(
    scannedDirectories,
    libraryObjectIds,
    claimedPaths,
    signal
  );

  const resolveChoice = createChoiceResolver();
  const ambiguousMatches: AmbiguousMatch[] = [];

  for (const entries of chunk(undecided, DISCOVERED_GAMES_CHUNK_SIZE)) {
    await Promise.all(
      entries.map(async ({ executablePath, objectIds }) => {
        const { choices, failed } = readLookups(
          await Promise.all(objectIds.map(resolveChoice))
        );

        if (failed) {
          logger.info(
            `[ScanInstalledGames] Skipping ${executablePath}, some of its ${objectIds.length} candidate lookups failed`
          );
          return;
        }

        if (choices.length === 0) {
          logger.info(
            `[ScanInstalledGames] Skipping ${executablePath}, none of its ${objectIds.length} candidates are in the catalogue`
          );
          return;
        }

        const external = choices.filter(
          (choice) => !libraryObjectIds.has(choice.objectId)
        );

        if (external.length === 0) {
          logger.info(
            `[ScanInstalledGames] Skipping ${executablePath}, every candidate is already in the library`
          );
          return;
        }

        if (choices.length === 1) {
          const [choice] = external;

          logger.info(
            `[ScanInstalledGames] ${executablePath} resolved to ${choice.objectId}, its only candidate in the catalogue`
          );

          if (!pathByObjectId.has(choice.objectId)) {
            pathByObjectId.set(choice.objectId, executablePath);
          }

          return;
        }

        logger.info(
          `[ScanInstalledGames] ${executablePath} needs a choice between ${external.length} of ${objectIds.length} candidates`
        );

        ambiguousMatches.push({ executablePath, choices: external });
      })
    );
  }

  const takenPaths = new Set([
    ...claimedPaths,
    ...[...pathByObjectId.values()].map(normalizePath),
    ...ambiguousMatches.map((match) => normalizePath(match.executablePath)),
  ]);

  await nameByFolder(
    collectUnnamedPaths(scannedDirectories, libraryObjectIds, takenPaths),
    resolveChoice,
    pathByObjectId,
    ambiguousMatches
  );

  const roots = scannedDirectories.map((scanned) =>
    normalizePath(scanned.directory)
  );

  const occupiedFolders = new Set(
    [...claimedPaths, ...[...pathByObjectId.values()].map(normalizePath)]
      .map((claimed) => installationFolderOf(claimed, roots))
      .filter((folder) => folder !== null)
  );

  const unoccupied = ambiguousMatches.filter((match) => {
    const folder = installationFolderOf(
      normalizePath(match.executablePath),
      roots
    );

    if (!folder || !occupiedFolders.has(folder)) return true;

    logger.info(
      `[ScanInstalledGames] Not asking about ${match.executablePath}, its folder already holds a game`
    );

    return false;
  });

  unoccupied.sort((a, b) => a.executablePath.localeCompare(b.executablePath));

  return { pathByObjectId, ambiguousMatches: unoccupied };
};

export const addGameOutsideLibrary = async (
  objectId: string,
  executablePath: string
): Promise<FoundGame | null> => {
  const assets = await getGameAssets(objectId, DISCOVERED_GAMES_SHOP).catch(
    (err) => {
      logger.error(
        `[ScanInstalledGames] Failed to fetch assets for ${objectId}:`,
        err
      );
      return null;
    }
  );

  if (!assets?.title) {
    logger.info(
      `[ScanInstalledGames] Not adding ${objectId}, no title for ${executablePath}`
    );
    return null;
  }

  const gameKey = levelKeys.game(DISCOVERED_GAMES_SHOP, objectId);
  const existingGame = await gamesSublevel.get(gameKey);

  const game: Game = updateGameExecutablePath(
    {
      ...existingGame,
      title: existingGame?.title ?? assets.title,
      iconUrl: assets.iconUrl,
      libraryHeroImageUrl: assets.libraryHeroImageUrl,
      logoImageUrl: assets.logoImageUrl,
      objectId,
      shop: DISCOVERED_GAMES_SHOP,
      remoteId: existingGame?.remoteId ?? null,
      isDeleted: false,
      playTimeInMilliseconds: existingGame?.playTimeInMilliseconds ?? 0,
      lastTimePlayed: existingGame?.lastTimePlayed ?? null,
      addedToLibraryAt: existingGame?.addedToLibraryAt ?? new Date(),
      platform: existingGame?.platform ?? null,
    },
    executablePath
  );

  await gamesSublevel.put(gameKey, game);
  await createGame(game).catch(() => {});

  if (AchievementWatcherManager.isBatching) {
    AchievementWatcherManager.trackBatchGame(DISCOVERED_GAMES_SHOP, objectId);
  } else {
    AchievementWatcherManager.firstSyncWithRemoteIfNeeded(
      DISCOVERED_GAMES_SHOP,
      objectId
    ).catch((err) => {
      logger.error(
        `[ScanInstalledGames] Failed to sync achievements for ${objectId}:`,
        err
      );
    });
  }

  logger.info(
    `[ScanInstalledGames] Added ${objectId} to the library: ${executablePath}`
  );

  return {
    title: game.title,
    executablePath,
    iconUrl: game.iconUrl ?? null,
  };
};

export const addGamesOutsideLibrary = async (
  pathByObjectId: Map<string, string>
): Promise<FoundGame[]> => {
  const addedGames: FoundGame[] = [];

  for (const entries of chunk(
    [...pathByObjectId],
    DISCOVERED_GAMES_CHUNK_SIZE
  )) {
    const results = await Promise.all(
      entries.map(([objectId, executablePath]) =>
        addGameOutsideLibrary(objectId, executablePath).catch((err) => {
          logger.error(
            `[ScanInstalledGames] Failed to add ${objectId} to the library:`,
            err
          );
          return null;
        })
      )
    );

    for (const result of results) {
      if (result) addedGames.push(result);
    }
  }

  return addedGames;
};

export const getScanNotificationDescriptionKey = (
  addedCount: number,
  linkedCount: number
) => {
  if (addedCount > 0 && linkedCount > 0) {
    return "scan_games_complete_added_and_linked_description";
  }

  if (addedCount > 0) return "scan_games_complete_added_description";

  return "scan_games_complete_linked_description";
};
