import fs from "node:fs";
import path from "node:path";
import { type Game } from "@types";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { updateGameExecutablePath } from "../update-executable-path";
import { isInstallerExecutableName } from "../find-game-installer";
import { GameFilesManager } from "@main/services/game-files-manager";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "@main/services/crossover";
import { runWithCloudSaveLaunchGate } from "@main/services/cloud-save";
import { WindowManager, logger, Wine } from "@main/services";
import { updateGameRecord } from "@main/services/game-record-updater";
import { CloudStreamingManager } from "@main/services/cloud-streaming-manager";
import { parseExecutablePath } from "../../events/helpers/parse-executable-path";
import { launchGameWithCloudSaveChecks } from "./launch-game-part-5";
import type { LaunchGameOptions } from "./launch-game-part-1";

export const hasLaunchableExecutable = (executablePath: string) => {
  if (!executablePath || !fs.existsSync(executablePath)) return false;

  try {
    return fs.existsSync(parseExecutablePath(executablePath));
  } catch {
    return false;
  }
};

export const launchGame = async (options: LaunchGameOptions) => {
  if (
    options.shop === "xbox" ||
    options.shop === "luna" ||
    options.shop === "geforce_now"
  ) {
    const gameKey = levelKeys.game(options.shop, options.objectId);
    const game = await gamesSublevel.get(gameKey).catch(() => null);
    await CloudStreamingManager.launchGame(
      game ?? ({
        title: options.objectId,
        objectId: options.objectId,
        shop: options.shop,
      } as Game)
    );
    return;
  }

  // Self-heal if game.executablePath was previously bound to an installer (e.g. setup.exe)
  if (
    options.executablePath &&
    isInstallerExecutableName(options.executablePath)
  ) {
    logger.info(
      `[launchGame] Detected installer executable bound as game executable (${options.executablePath}); attempting to rebind installed game executable`
    );
    const gameKey = levelKeys.game(options.shop, options.objectId);
    const [download, game] = await Promise.all([
      downloadsSublevel.get(gameKey).catch(() => null),
      gamesSublevel.get(gameKey).catch(() => null),
    ]);
    const winePrefixPath = Wine.getEffectivePrefixPath(
      game?.winePrefixPath,
      options.objectId
    );
    const effectiveWinePrefixPath =
      process.platform === "darwin"
        ? (winePrefixPath ??
          path.join(
            await CrossOverDetector.getBottlesDirectory(),
            DEFAULT_BOTTLE_NAME
          ))
        : winePrefixPath;

    const bound = await new GameFilesManager(
      options.shop,
      options.objectId
    ).searchAndBindInstalledExecutable(
      download?.installerStartedAt ?? 0,
      effectiveWinePrefixPath
    );

    if (bound) {
      const refreshed = await gamesSublevel.get(gameKey).catch(() => null);
      if (
        refreshed?.executablePath &&
        !isInstallerExecutableName(refreshed.executablePath)
      ) {
        options = {
          ...options,
          executablePath: refreshed.executablePath,
        };
      }
    } else {
      await updateGameRecord(gameKey, (current) =>
        updateGameExecutablePath(current, null)
      );
      WindowManager.sendToAppWindows("on-library-batch-complete");
      WindowManager.sendToAppWindows(
        "on-game-executable-not-found",
        options.shop,
        options.objectId
      );
      return null;
    }
  }

  if (!hasLaunchableExecutable(options.executablePath)) {
    logger.warn("Game executable not found", {
      shop: options.shop,
      objectId: options.objectId,
      executablePath: options.executablePath,
    });
    WindowManager.sendToAppWindows(
      "on-game-executable-not-found",
      options.shop,
      options.objectId
    );

    if (options.shop === "steam") {
      void import(
        "@main/services/steam-integration/link-imported-steam-executables"
      )
        .then(({ refreshSteamGameExecutable }) =>
          refreshSteamGameExecutable(options.objectId)
        )
        .then((changed) => {
          if (changed) {
            WindowManager.sendToAppWindows("on-library-batch-complete");
          }
        });
    }

    return null;
  }

  return runWithCloudSaveLaunchGate(options.objectId, options.shop, () =>
    launchGameWithCloudSaveChecks(options)
  );
};
