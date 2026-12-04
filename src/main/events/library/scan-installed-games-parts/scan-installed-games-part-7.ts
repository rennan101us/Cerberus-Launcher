import { GameExecutables, logger, WindowManager } from "@main/services";
import { CrossOverDiscovery } from "@main/services/crossover";
import { findInstalledSteamGames, getDefaultScanDirectories, scanDirectories } from "./scan-installed-games-part-2";
import { loadLibraryGames, logScannedDirectories, linkLibraryGames, collectSteamGamesToAdd, publishScanNotification } from "./scan-installed-games-part-6";
import { getCatalogFileNames, normalizePath, DISCOVERED_GAMES_SHOP } from "./scan-installed-games-part-1";
import { findGamesOutsideLibrary, addGamesOutsideLibrary } from "./scan-installed-games-part-5";
import type { CancelSignal, ScanResult, AmbiguousMatch } from "./scan-installed-games-part-1";
import type { InstalledSteamGames } from "./scan-installed-games-part-2";

export const runScan = async (
  signal: CancelSignal,
  additionalDirectories: string[],
  includeDefaultDirectories: boolean,
  addGamesToLibrary: boolean
): Promise<ScanResult> => {
  if (!(await GameExecutables.ensureLoaded(true))) {
    throw new Error("game-executable-catalogue-unavailable");
  }

  const installedSteamGames: InstalledSteamGames = includeDefaultDirectories
    ? await findInstalledSteamGames()
    : { executables: new Map(), unresolvedDirectories: [] };
  const baseDirectories = includeDefaultDirectories
    ? await getDefaultScanDirectories(installedSteamGames.unresolvedDirectories)
    : [];
  const directories = [...baseDirectories, ...additionalDirectories];
  const steamExecutables = installedSteamGames.executables;

  const games = await loadLibraryGames();

  const scannedDirectories = await scanDirectories(
    directories,
    getCatalogFileNames(),
    signal
  );
  logScannedDirectories(scannedDirectories);

  const claimedPaths = new Set(
    games.flatMap(({ game }) =>
      game.executablePath ? [normalizePath(game.executablePath)] : []
    )
  );
  const gamesToScan = games.filter(({ game }) => !game.executablePath);
  const linkedGames = await linkLibraryGames(
    gamesToScan,
    steamExecutables,
    scannedDirectories,
    claimedPaths,
    signal
  );

  const libraryObjectIds = new Set(
    games
      .filter(({ game }) => game.shop === DISCOVERED_GAMES_SHOP)
      .map(({ game }) => game.objectId)
  );

  const steamPathByObjectId = addGamesToLibrary
    ? collectSteamGamesToAdd(steamExecutables, libraryObjectIds, claimedPaths)
    : new Map<string, string>();

  const outsideLibrary =
    addGamesToLibrary && !signal.cancelled
      ? await findGamesOutsideLibrary(
          scannedDirectories,
          libraryObjectIds,
          claimedPaths,
          signal
        )
      : {
          pathByObjectId: new Map<string, string>(),
          ambiguousMatches: [] as AmbiguousMatch[],
        };

  const addedGames = signal.cancelled
    ? []
    : await addGamesOutsideLibrary(
        new Map([...steamPathByObjectId, ...outsideLibrary.pathByObjectId])
      );

  if (process.platform === "darwin" && addGamesToLibrary && !signal.cancelled) {
    const importedBottleGames =
      await CrossOverDiscovery.autoImportBottleGames().catch(() => 0);
    if (importedBottleGames > 0) {
      logger.info(
        `[ScanInstalledGames] Auto-imported ${importedBottleGames} Red Wine bottle games`
      );
    }
  }

  logger.info(
    `[ScanInstalledGames] Linked ${linkedGames.length} of ${gamesToScan.length} games in the library, added ${addedGames.length} new ones, ${outsideLibrary.ambiguousMatches.length} need a choice`
  );

  WindowManager.sendToAppWindows("on-library-batch-complete");

  if (!signal.cancelled) {
    await publishScanNotification(
      addedGames.length,
      linkedGames.length,
      outsideLibrary.ambiguousMatches.length
    );
  }

  return {
    linkedGames,
    addedGames,
    ambiguousMatches: outsideLibrary.ambiguousMatches,
    total: gamesToScan.length,
  };
};
