import { downloadsSublevel, levelKeys } from "@main/level";
import type { GameShop } from "@types";
import { GameFilesManager, logger, WindowManager } from "@main/services";
import { startInstalledExecutablePolling, stopInstalledExecutablePolling } from "@main/helpers/installed-executable-poller";
import { describeInstallerExit, updateInstallerState } from "./open-game-installer-part-2";
import { isSuccessfulExit, QUICK_INSTALLER_EXIT_MS } from "./open-game-installer-part-1";

export const handleInstallerExit = async (
  shop: GameShop,
  objectId: string,
  installerStartedAt: number,
  winePrefixPath: string | null,
  exitCode: number | null
) => {
  logger.info(
    `[GameInstaller] Installer for ${objectId} ${describeInstallerExit(exitCode)}`
  );

  const gameKey = levelKeys.game(shop, objectId);
  const download = await downloadsSublevel.get(gameKey);

  if (download?.installerStartedAt !== installerStartedAt) {
    logger.info(
      `[GameInstaller] Ignoring the exit of an older installer run for ${objectId}`
    );
    return;
  }

  stopInstalledExecutablePolling(gameKey);

  if (!isSuccessfulExit(exitCode)) {
    logger.info(`[GameInstaller] Reset ${objectId} back to Install`);
    await updateInstallerState(gameKey, {
      installerRunning: false,
      installerLaunched: false,
    });
    return;
  }

  const executableFound = await new GameFilesManager(
    shop,
    objectId
  ).searchAndBindInstalledExecutable(installerStartedAt, winePrefixPath);

  const exitedQuickly =
    Date.now() - installerStartedAt < QUICK_INSTALLER_EXIT_MS;

  logger.info(
    executableFound
      ? `[GameInstaller] Found the installed executable for ${objectId}`
      : `[GameInstaller] No installed executable found for ${objectId} yet, polling for it`
  );

  await updateInstallerState(gameKey, { installerRunning: false });

  if (!executableFound) {
    startInstalledExecutablePolling(
      shop,
      objectId,
      installerStartedAt,
      winePrefixPath
    );
  }

  WindowManager.sendToAppWindows("on-library-batch-complete");

  if (!executableFound && exitedQuickly) return;

  WindowManager.sendToAppWindows(
    "on-game-installer-closed",
    shop,
    objectId,
    executableFound
  );
};
