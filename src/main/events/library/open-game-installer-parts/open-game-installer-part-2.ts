import fs from "node:fs";
import path from "node:path";
import { downloadsSublevel } from "@main/level";
import type { Download } from "@types";
import { logger, WindowManager, CrossOverRunner, detectRepackInstaller } from "@main/services";
import { AppLogHub } from "@main/services/app-log-hub";
import { InstallerBottleBusyError } from "@main/services/crossover/bottle-installer-process";
import { canUseFitGirlNativeExtractor, runFitGirlNativeExtractor, sanitizeFitGirlDestName } from "@main/services/crossover/fitgirl-native-extractor";
import { emitInstallerProgress, startDirectoryProgressMonitor } from "@main/helpers/installer-progress-tracker";
import { estimateInstallerSourceBytes } from "@main/helpers/installer-silent-args";
import { spawnInstaller, trackedLaunch, ELEVATION_ERROR_CODES, launchInstallerElevated, openUntracked, launchInstallerWithUmu, isSuccessfulExit, UAC_DECLINED_EXIT_CODE } from "./open-game-installer-part-1";
import type { InstallerLaunchOptions, InstallerLaunchResult } from "./open-game-installer-part-1";

export const executeWindowsInstaller = async (
  filePath: string,
  options: InstallerLaunchOptions
): Promise<InstallerLaunchResult> => {
  const direct = await spawnInstaller({
    command: filePath,
    args: [],
    cwd: path.dirname(filePath),
    failureMessage: "Failed to execute game installer directly",
    onExit: options.onExit,
  });
  if (direct.spawned) return trackedLaunch(filePath, "directly");

  if (direct.errorCode && ELEVATION_ERROR_CODES.has(direct.errorCode)) {
    const elevated = await launchInstallerElevated(filePath, options);
    if (elevated.spawned) return trackedLaunch(filePath, "with elevation");
  }

  return await openUntracked(filePath);
};

export const executeLinuxInstaller = async (
  filePath: string,
  options: InstallerLaunchOptions
): Promise<InstallerLaunchResult> => {
  try {
    await launchInstallerWithUmu(filePath, options);
    return trackedLaunch(filePath, "with umu-run");
  } catch (error) {
    logger.error("Failed to execute game installer with umu-run", error);
  }

  const wine = await spawnInstaller({
    command: "wine",
    args: [filePath],
    cwd: path.dirname(filePath),
    env: options.winePrefixPath
      ? { ...process.env, WINEPREFIX: options.winePrefixPath }
      : undefined,
    failureMessage: "Failed to execute game installer with wine",
    onExit: options.onExit,
  });
  if (wine.spawned) return trackedLaunch(filePath, "with wine");

  return await openUntracked(filePath);
};

export const executeDarwinInstaller = async (
  filePath: string,
  options: InstallerLaunchOptions
): Promise<InstallerLaunchResult> => {
  const ext = path.extname(filePath).toLowerCase();
  const isWindowsInstaller = [".exe", ".msi", ".bat", ".cmd"].includes(ext);

  if (!isWindowsInstaller) {
    if ([".pkg", ".dmg", ".app"].includes(ext)) {
      return await openUntracked(filePath);
    }
  }

  const repackInfo = detectRepackInstaller(filePath);
  if (repackInfo.isFitGirl) {
    if (canUseFitGirlNativeExtractor(filePath)) {
      logger.info(
        `[GameInstaller] FitGirl repack detected (${repackInfo.reason}); using native Cerberus FitGirl extractor`
      );
      AppLogHub.info(
        "crossover",
        "FitGirl repack detectado: extraindo automaticamente via extrator nativo do Cerberus (sem abrir setup.exe)."
      );
      try {
        const nativeRes = await runFitGirlNativeExtractor({
          installerPath: filePath,
          destRootDir: options.installRootDir,
          onProgress: (percent) => {
            if (options.shop && options.gameId) {
              emitInstallerProgress(options.shop, options.gameId, percent);
            }
          },
          onExit: (exitCode) => {
            if (options.shop && options.gameId) {
              emitInstallerProgress(
                options.shop,
                options.gameId,
                isSuccessfulExit(exitCode) ? 100 : null
              );
            }
            options.onExit(exitCode);
          },
          onFallback: () => {
            void CrossOverRunner.executeInstaller({
              installerPath: filePath,
              onExit: options.onExit,
            }).catch((fallbackError) => {
              logger.error(
                "Fallback to Red Wine FitGirl Safe Mode failed",
                fallbackError
              );
              options.onExit(1);
            });
          },
        });
        if (nativeRes.spawned) {
          return trackedLaunch(filePath, "with Cerberus Native FitGirl Extractor");
        }
      } catch (error) {
        if (error instanceof InstallerBottleBusyError) {
          return { launched: false, tracked: false, unavailable: "bottle-busy" };
        }
        logger.warn(
          "[GameInstaller] Native FitGirl extractor failed to start, falling back to Red Wine Safe Mode",
          error
        );
      }
    }

    logger.info(
      `[GameInstaller] FitGirl repack detected (${repackInfo.reason}); launching in Safe Mode (recommend checking 'Limit installer to 2GB RAM')`
    );
    AppLogHub.info(
      "crossover",
      "FitGirl repack detectado: Safe Mode ativado. Recomendação: marque 'Limit installer to 2GB RAM' no assistente."
    );
  }

  try {
    let stopMonitor: ((finalSuccess?: boolean) => void) | null = null;
    if (options.shop && options.gameId && options.installRootDir) {
      const targetDir = path.join(
        options.installRootDir,
        sanitizeFitGirlDestName(path.basename(path.dirname(filePath)))
      );
      const expectedBytes = await estimateInstallerSourceBytes(filePath);
      stopMonitor = startDirectoryProgressMonitor({
        shop: options.shop,
        objectId: options.gameId,
        targetDir,
        expectedBytes,
      });
    } else if (options.shop && options.gameId) {
      emitInstallerProgress(options.shop, options.gameId, 0);
    }

    const result = await CrossOverRunner.executeInstaller({
      installerPath: filePath,
      onExit: (exitCode) => {
        stopMonitor?.(isSuccessfulExit(exitCode));
        options.onExit(exitCode);
      },
    });
    if (!result.spawned) {
      stopMonitor?.(false);
    }
    if (result.spawned) {
      return trackedLaunch(
        filePath,
        repackInfo.isFitGirl
          ? "with Red Wine (FitGirl Safe Mode)"
          : repackInfo.isRepack
            ? "with Red Wine (Repack Safe Mode)"
            : "with Red Wine"
      );
    }
  } catch (error) {
    if (error instanceof InstallerBottleBusyError) {
      return { launched: false, tracked: false, unavailable: "bottle-busy" };
    }
    if (!fs.existsSync(filePath)) {
      return { launched: false, tracked: false, unavailable: "missing" };
    }
    logger.error("Failed to execute game installer with Red Wine", error);
  }

  return { launched: false, tracked: false };
};

export const executeGameInstaller = async (
  filePath: string,
  options: InstallerLaunchOptions
): Promise<InstallerLaunchResult> => {
  if (process.platform === "win32") {
    return await executeWindowsInstaller(filePath, options);
  }

  if (process.platform === "linux") {
    return await executeLinuxInstaller(filePath, options);
  }

  if (process.platform === "darwin") {
    return await executeDarwinInstaller(filePath, options);
  }

  return await openUntracked(filePath);
};

export const describeInstallerExit = (exitCode: number | null) => {
  if (exitCode === 0) return "completed";
  if (isSuccessfulExit(exitCode)) {
    return `completed and asked for a restart (exit code ${exitCode})`;
  }
  if (exitCode === UAC_DECLINED_EXIT_CODE) return "UAC prompt declined";
  if (exitCode === null) return "terminated without an exit code";
  return `cancelled or failed with exit code ${exitCode}`;
};

export const updateInstallerState = async (
  gameKey: string,
  state: Pick<
    Download,
    | "installerLaunched"
    | "installerRunning"
    | "installerStartedAt"
    | "installerPath"
  >
) => {
  const download = await downloadsSublevel.get(gameKey);
  if (!download) return;

  await downloadsSublevel.put(gameKey, { ...download, ...state });
  WindowManager.sendDownloadsUpdated();
};
