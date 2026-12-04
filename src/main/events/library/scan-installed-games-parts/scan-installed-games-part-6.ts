import { t } from "i18next";
import { registerEvent } from "../../register-event";
import { updateGameExecutablePath } from "@main/helpers/update-executable-path";
import { gamesSublevel, levelKeys } from "@main/level";
import { AchievementWatcherManager } from "@main/services/achievements/achievement-watcher-manager";
import { GameExecutables, LocalNotificationManager, logger } from "@main/services";
import { runAutomaticCloudSaveSync } from "@main/services/cloud-save";
import { clearMissingExecutables } from "@main/services/clear-missing-executables";
import { trackAchievementBatchGame } from "@main/services/achievements/achievement-batch-games";
import type { Game } from "@types";
import { getScanNotificationDescriptionKey } from "./scan-installed-games-part-5";
import { inflightScans, DISCOVERED_GAMES_SHOP, normalizePath } from "./scan-installed-games-part-1";
import { runScan } from "./scan-installed-games-part-7";
import { resolveExecutablePath } from "./scan-installed-games-part-3";
import type { ScanResult, CancelSignal, ScannedDirectory, FoundGame } from "./scan-installed-games-part-1";

export const getScanNotificationKeys = (
  addedCount: number,
  linkedCount: number,
  pendingCount: number
) => {
  if (addedCount + linkedCount > 0) {
    return {
      title: "scan_games_complete_title",
      description: getScanNotificationDescriptionKey(addedCount, linkedCount),
    };
  }

  if (pendingCount > 0) {
    return {
      title: "scan_games_complete_title",
      description: "scan_games_complete_pending_description",
    };
  }

  return {
    title: "scan_games_no_results_title",
    description: "scan_games_no_results_description",
  };
};

export async function publishScanNotification(
  addedCount: number,
  linkedCount: number,
  pendingCount: number
): Promise<void> {
  const keys = getScanNotificationKeys(addedCount, linkedCount, pendingCount);

  await LocalNotificationManager.createNotification(
    "SCAN_GAMES_COMPLETE",
    t(keys.title, { ns: "notifications" }),
    t(keys.description, {
      ns: "notifications",
      added: addedCount,
      linked: linkedCount,
      pending: pendingCount,
    }),
    { url: "/library?openScanModal=true" }
  );
}

export const scanInstalledGames = async (
  _event: Electron.IpcMainInvokeEvent,
  additionalDirectories: string[] = [],
  includeDefaultDirectories = true,
  addGamesToLibrary = true,
  requestId?: string
): Promise<ScanResult> => {
  const signal: CancelSignal = { cancelled: false };
  if (requestId) inflightScans.set(requestId, signal);

  try {
    return await AchievementWatcherManager.runBatch(() =>
      runScan(
        signal,
        additionalDirectories,
        includeDefaultDirectories,
        addGamesToLibrary
      )
    );
  } finally {
    if (requestId) inflightScans.delete(requestId);
  }
};

export const cancelScanInstalledGames = async (
  _event: Electron.IpcMainInvokeEvent,
  requestId: string
) => {
  const signal = inflightScans.get(requestId);

  if (signal) {
    signal.cancelled = true;
    logger.info(`[ScanInstalledGames] Cancelling scan ${requestId}`);
  }
};

registerEvent("scanInstalledGames", scanInstalledGames);
registerEvent("cancelScanInstalledGames", cancelScanInstalledGames);

export interface LibraryGameEntry {
  key: string;
  game: Game;
}

export const loadLibraryGames = async (): Promise<LibraryGameEntry[]> => {
  const libraryGames = await gamesSublevel
    .iterator()
    .all()
    .then((results) =>
      results
        .filter(
          ([_key, game]) => game.isDeleted === false && game.shop !== "custom"
        )
        .map(([key, game]) => ({ key, game }))
    );
  const clearedGames = new Map(
    (await clearMissingExecutables(libraryGames.map(({ game }) => game))).map(
      (game) => [levelKeys.game(game.shop, game.objectId), game]
    )
  );

  if (clearedGames.size > 0) {
    logger.info(
      `[ScanInstalledGames] Cleared ${clearedGames.size} missing executables`
    );
  }

  return libraryGames.map(({ key, game }) => ({
    key,
    game: clearedGames.get(key) ?? game,
  }));
};

export const logScannedDirectories = (scannedDirectories: ScannedDirectory[]) => {
  for (const scanned of scannedDirectories) {
    logger.info(
      `[ScanInstalledGames] Scanned ${scanned.directory}: ${scanned.relativeFilePaths.length} files, ${scanned.pathsByFileName.size} known executable names`
    );

    logger.info(
      `[ScanInstalledGames] Known executables under ${scanned.directory}: ${[...scanned.pathsByFileName.keys()].sort((a, b) => a.localeCompare(b)).join(", ")}`
    );
  }
};

export const findLibraryGameExecutable = (
  game: Game,
  steamExecutables: Map<string, string>,
  claimedPaths: Set<string>,
  scannedDirectories: ScannedDirectory[]
) => {
  const steamPath =
    game.shop === DISCOVERED_GAMES_SHOP
      ? steamExecutables.get(game.objectId)
      : undefined;
  if (steamPath && !claimedPaths.has(normalizePath(steamPath))) {
    return steamPath;
  }

  const executables = GameExecutables.getExecutablesForGame(game.objectId);
  return executables
    ? resolveExecutablePath(executables, scannedDirectories)
    : null;
};

export const linkLibraryGames = async (
  gamesToScan: LibraryGameEntry[],
  steamExecutables: Map<string, string>,
  scannedDirectories: ScannedDirectory[],
  claimedPaths: Set<string>,
  signal: CancelSignal
): Promise<FoundGame[]> => {
  const linkedGames: FoundGame[] = [];

  for (const { key, game } of gamesToScan) {
    if (signal.cancelled) break;

    const foundPath = findLibraryGameExecutable(
      game,
      steamExecutables,
      claimedPaths,
      scannedDirectories
    );
    if (!foundPath) continue;

    await gamesSublevel.put(key, updateGameExecutablePath(game, foundPath));
    trackAchievementBatchGame(key);
    void runAutomaticCloudSaveSync(
      game.objectId,
      game.shop,
      "environment-changed"
    );

    logger.info(
      `[ScanInstalledGames] Found executable for ${game.objectId}: ${foundPath}`
    );

    linkedGames.push({
      title: game.title,
      executablePath: foundPath,
      iconUrl: game.iconUrl ?? null,
    });
    claimedPaths.add(normalizePath(foundPath));
  }

  return linkedGames;
};

export const collectSteamGamesToAdd = (
  steamExecutables: Map<string, string>,
  libraryObjectIds: Set<string>,
  claimedPaths: Set<string>
) => {
  const steamPathByObjectId = new Map<string, string>();

  for (const [objectId, executablePath] of steamExecutables) {
    if (libraryObjectIds.has(objectId)) continue;
    if (claimedPaths.has(normalizePath(executablePath))) continue;

    steamPathByObjectId.set(objectId, executablePath);
    libraryObjectIds.add(objectId);
    claimedPaths.add(normalizePath(executablePath));
  }

  return steamPathByObjectId;
};
