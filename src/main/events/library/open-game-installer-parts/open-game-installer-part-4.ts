import { shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import type { GameInstallerOpenResult, GameShop } from "@types";
import { GameFilesManager, logger, Wine, WindowManager, CrossOverDetector, CrossOverDiscovery, DEFAULT_BOTTLE_NAME } from "@main/services";
import { updateGameRecord } from "@main/services/game-record-updater";
import { updateGameExecutablePath } from "@main/helpers/update-executable-path";
import { findDownloadInstaller, findDownloadMacTarget, getDownloadFolderPath, isInstallerExecutableName } from "@main/helpers/find-game-installer";
import { getDownloadsPath } from "@main/events/helpers/get-downloads-path";
import { endInstallerRun, markInstallerRunLive, stopInstalledExecutablePolling } from "@main/helpers/installed-executable-poller";
import { runningInstallers, releaseRunningInstaller, MAX_INSTALLER_TRACKING_MS } from "./open-game-installer-part-1";
import { updateInstallerState, executeGameInstaller } from "./open-game-installer-part-2";
import { handleInstallerExit } from "./open-game-installer-part-3";

export const openGameInstallerForGame = async (
  shop: GameShop,
  objectId: string,
  expectedDownloadTimestamp?: number
): Promise<GameInstallerOpenResult> => {
  const gameKey = levelKeys.game(shop, objectId);
  const download = await downloadsSublevel.get(gameKey);
  if (expectedDownloadTimestamp !== undefined && download?.timestamp !== expectedDownloadTimestamp) {
    return "changed";
  }
  const game = await gamesSublevel.get(gameKey).catch(() => null);
  const winePrefixPath = Wine.getEffectivePrefixPath(
    game?.winePrefixPath,
    objectId
  );
  const effectiveWinePrefixPath =
    process.platform === "darwin"
      ? (winePrefixPath ??
        path.join(
          await CrossOverDetector.getBottlesDirectory(),
          DEFAULT_BOTTLE_NAME
        ))
      : winePrefixPath;

  const gamePath = download ? await getDownloadFolderPath(download) : null;

  if (!gamePath || !fs.existsSync(gamePath)) return "missing";

  const isFile = fs.lstatSync(gamePath).isFile();
  const nativeTarget = download && process.platform === "darwin" &&
    (shop === "mac_native" || download.gog?.platform !== "windows" && download.shop === "gog")
    ? await findDownloadMacTarget(download)
    : null;
  const isNativeMac = process.platform === "darwin" &&
    (shop === "mac_native" || download?.gog?.platform === "mac" || nativeTarget !== null);
  const isSingleFileInstaller = isInstallerExecutableName(gamePath) &&
    !/^unins(?:tall)?\d*\.exe$/i.test(path.basename(gamePath));
  if (isFile && !isSingleFileInstaller && !isNativeMac) {
    shell.showItemInFolder(gamePath);
    return "revealed";
  }

  if (runningInstallers.has(gameKey) || download?.installerRunning) {
    logger.info(`[GameInstaller] Installer for ${objectId} is already running`);
    return "already-running";
  }

  const installerStartedAt = Date.now();
  runningInstallers.set(gameKey, installerStartedAt);
  stopInstalledExecutablePolling(gameKey);

  if (isNativeMac) {
    try {
      if (nativeTarget?.kind === "app") {
        const updated = await updateGameRecord(gameKey, (current) =>
          updateGameExecutablePath(current, nativeTarget.path)
        );
        releaseRunningInstaller(gameKey, installerStartedAt);
        await updateInstallerState(gameKey, {
          installerLaunched: false,
          installerRunning: false,
        });
        WindowManager.sendToAppWindows("on-library-batch-complete");
        return updated?.executablePath === nativeTarget.path ? "playable" : "failed";
      }
      if (nativeTarget?.kind === "package") {
        releaseRunningInstaller(gameKey, installerStartedAt);
        return (await shell.openPath(nativeTarget.path)) ? "failed" : "started";
      }
    } catch (err) {
      logger.warn("[GameInstaller] Could not open macOS installer:", err);
    }
    releaseRunningInstaller(gameKey, installerStartedAt);
    if (isFile) {
      shell.showItemInFolder(gamePath);
      return "revealed";
    }
    return (await shell.openPath(gamePath)) ? "failed" : "revealed";
  }

  const installerPath = isFile ? gamePath : await findDownloadInstaller(download).catch(() => null);

  if (!installerPath) {
    // 1. Check if the game is already portable / pre-extracted
    const bound = await new GameFilesManager(shop, objectId)
      .searchAndBindExecutable()
      .catch(() => false);

    if (bound) {
      logger.info(
        `[GameInstaller] Game ${objectId} is portable; automatically bound executable`
      );
      releaseRunningInstaller(gameKey, installerStartedAt);
      await updateInstallerState(gameKey, {
        installerLaunched: false,
        installerRunning: false,
      });
      WindowManager.sendToAppWindows("on-library-batch-complete");
      return "playable";
    }

    // 2. On macOS, scan gamePath for any executable candidates (excluding installers)
    if (process.platform === "darwin") {
      const candidates = (
        await CrossOverDiscovery.findExecutablesInDir(gamePath, 0, 3).catch(
          () => [] as string[]
        )
      ).filter((c) => !isInstallerExecutableName(c));

      if (candidates.length > 0) {
        const primary = CrossOverDiscovery.pickPrimaryExecutable(
          path.basename(gamePath),
          candidates
        );
        const updated = await updateGameRecord(gameKey, (current) =>
          updateGameExecutablePath(current, primary)
        );
        logger.info(
          `[GameInstaller] Bound detected primary executable: ${primary}`
        );
        releaseRunningInstaller(gameKey, installerStartedAt);
        await updateInstallerState(gameKey, {
          installerLaunched: false,
          installerRunning: false,
        });
        WindowManager.sendToAppWindows("on-library-batch-complete");
        return updated?.executablePath === primary ? "playable" : "failed";
      }
    }

    releaseRunningInstaller(gameKey, installerStartedAt);
    return (await shell.openPath(gamePath)) ? "failed" : "revealed";
  }

  let installerFinished = false;
  let trackingTimeout: NodeJS.Timeout | null = null;
  let markLaunchRecorded = () => {};
  const launchRecorded = new Promise<void>((resolve) => {
    markLaunchRecorded = resolve;
  });

  const afterLaunchRecorded = (callback: () => Promise<void>) => {
    if (installerFinished) return;
    installerFinished = true;
    if (trackingTimeout) clearTimeout(trackingTimeout);
    releaseRunningInstaller(gameKey, installerStartedAt);
    endInstallerRun(gameKey, installerStartedAt);
    void launchRecorded.then(callback).catch((error) => {
      logger.error("Failed to update the installer state", error);
    });
  };

  const configuredInstallRoot = await getDownloadsPath().catch(() => undefined);

  const launchResult = await executeGameInstaller(installerPath, {
    shop,
    gameId: objectId,
    installRootDir: configuredInstallRoot,
    winePrefixPath: effectiveWinePrefixPath,
    protonPath: game?.protonPath,
    onExit: (exitCode) =>
      afterLaunchRecorded(() =>
        handleInstallerExit(
          shop,
          objectId,
          installerStartedAt,
          effectiveWinePrefixPath,
          exitCode
        )
      ),
    onCancel: () =>
      afterLaunchRecorded(() =>
        updateInstallerState(gameKey, {
          installerLaunched: false,
          installerRunning: false,
        })
      ),
    onUntrackedLaunch: () =>
      afterLaunchRecorded(() =>
        updateInstallerState(gameKey, {
          installerLaunched: true,
          installerRunning: false,
        })
      ),
  }).catch((error) => {
    releaseRunningInstaller(gameKey, installerStartedAt);
    markLaunchRecorded();
    throw error;
  });
  const { launched, tracked } = launchResult;

  if (!launched || !tracked)
    releaseRunningInstaller(gameKey, installerStartedAt);

  if (launched && tracked && !installerFinished) {
    markInstallerRunLive(gameKey, installerStartedAt);
    trackingTimeout = setTimeout(() => {
      if (installerFinished) return;

      logger.info(
        `[GameInstaller] Installer for ${objectId} is still open after two hours, allowing it to be relaunched`
      );
      releaseRunningInstaller(gameKey, installerStartedAt);
      void launchRecorded
        .then(() => updateInstallerState(gameKey, { installerRunning: false }))
        .catch((error) => {
          logger.error("Failed to update the installer state", error);
        });
    }, MAX_INSTALLER_TRACKING_MS);
    trackingTimeout.unref();
  }

  try {
    if (launched) {
      await updateInstallerState(gameKey, {
        installerLaunched: true,
        installerRunning: tracked && !installerFinished,
        installerStartedAt,
        installerPath,
      });
    }
  } finally {
    markLaunchRecorded();
  }

  return launched ? "started" : (launchResult.unavailable ?? "failed");
};
