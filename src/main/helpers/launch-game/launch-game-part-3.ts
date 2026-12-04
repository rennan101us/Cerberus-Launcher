import { GameShop, type Game } from "@types";
import { levelKeys } from "@main/level";
import { clearCloudSaveLaunchGuard } from "@main/services/cloud-save";
import { WindowManager, logger, Wine } from "@main/services";
import { CommonRedistManager } from "@main/services/common-redist-manager";
import { isValidWinePrefix, isWindowsExecutable, resolveProtonPathForLaunch } from "./launch-game-part-1";
import { cleanupStaleCompatibilityProcesses, prepareCompatibilityPrefixForCloudSave } from "./launch-game-part-2";
import type { PreparedLinuxCompatibility } from "./launch-game-part-2";
import type { LinuxCompatibilityLaunchContext } from "./launch-game-part-1";

export const prepareSteamCompatibilityForCloudSave = (
  compatibilityPrefixPath: string
): PreparedLinuxCompatibility => {
  const prefixValid = isValidWinePrefix(compatibilityPrefixPath);
  const prefixReadyForRestore =
    prefixValid && Wine.isPrefixReadyForRestore(compatibilityPrefixPath);

  logger.info("[Cloud Save] Resolved Steam compatibility prefix", {
    compatibilityPrefixPath,
    prefixValid,
    prefixReadyForRestore,
  });

  return {
    context: {
      protonPath: null,
      winePrefixPath: compatibilityPrefixPath,
    },
    prefixReadyForRestore,
    prefixSafeForUpload: prefixReadyForRestore,
  };
};

export class ManagedEpicLaunchBlockedError extends Error {}

export const prepareLinuxCompatibilityForLaunch = async (
  parsedPath: string,
  game: Game | undefined,
  objectId: string,
  shop: GameShop,
  shouldPrepareForCloudSave: boolean
): Promise<PreparedLinuxCompatibility> => {
  if (process.platform !== "linux" || !isWindowsExecutable(parsedPath)) {
    return {
      context: null,
      prefixReadyForRestore: true,
      prefixSafeForUpload: true,
    };
  }

  const requestedWinePrefixPath = Wine.getEffectivePrefixPath(
    game?.winePrefixPath,
    objectId
  );
  let context: LinuxCompatibilityLaunchContext = {
    protonPath: await resolveProtonPathForLaunch(game?.protonPath),
    winePrefixPath: await Wine.resolvePrefixPath(requestedWinePrefixPath),
  };
  logger.info("[Cloud Save] Resolved authoritative launch prefix", {
    shop,
    objectId,
    requestedWinePrefixPath,
    canonicalWinePrefixPath: context.winePrefixPath,
    prefixSource: game?.winePrefixPath ? "game" : "default",
  });
  await cleanupStaleCompatibilityProcesses(objectId, context.winePrefixPath);

  if (!shouldPrepareForCloudSave) {
    return {
      context,
      prefixReadyForRestore: true,
      prefixSafeForUpload: true,
    };
  }

  const prefixPreparation = await prepareCompatibilityPrefixForCloudSave(
    context,
    levelKeys.game(shop, objectId),
    objectId
  );
  context = {
    ...context,
    winePrefixPath: prefixPreparation.winePrefixPath,
  };
  return {
    context,
    prefixReadyForRestore: prefixPreparation.readyForRestore,
    prefixSafeForUpload: prefixPreparation.safeForUpload,
    prefixGenerationOverride: prefixPreparation.generationOverride,
  };
};

export const redirectBlockedCloudSaveLaunch = (
  shop: GameShop,
  objectId: string,
  title: string,
  searchParam: "openCloudSavePathApproval" | "openCloudSaveConflict"
) => {
  const searchParams = new URLSearchParams({
    title,
    [searchParam]: "1",
  });
  clearCloudSaveLaunchGuard(objectId, shop);
  WindowManager.closeGameLauncherWindow();
  WindowManager.redirectToGameWindow(
    `game/${shop}/${objectId}?${searchParams.toString()}`
  );
};

export const runCommonRedistPreflight = async (shop: GameShop, objectId: string) => {
  if (process.platform !== "win32") return;

  try {
    logger.log("Starting preflight check for game launch", {
      shop,
      objectId,
    });
    const preflightPassed = await CommonRedistManager.runPreflight();
    logger.log("Preflight check result", { passed: preflightPassed });
  } catch (error) {
    logger.error("Preflight check failed with error", error);
  }
};
