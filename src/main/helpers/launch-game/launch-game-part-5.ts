import { shell } from "electron";
import { type UserPreferences } from "@types";
import { db, downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { isEpicUpdateInterrupted } from "@shared";
import { updateGameExecutablePath } from "../update-executable-path";
import { clearCloudSaveLaunchGuard, canRunAutomaticCloudSaveSync, canCreateCloudSaveUploadGuard, createPendingCloudSaveCustomPathApproval, getCloudSaveGameContext, runAutomaticCloudSaveSyncDetailed, setCloudSaveLaunchGuard, shouldBlockGameLaunchForCloudSave } from "@main/services/cloud-save";
import { WindowManager, logger, PowerSaveBlockerManager, launchedGamePids } from "@main/services";
import { clearGameLauncherStatuses } from "@main/services/game-launcher-status";
import { updateGameRecord } from "@main/services/game-record-updater";
import { dispatchSteamProtocolLaunch } from "@main/services/steam-integration/steam-protocol-launch-dispatch";
import { resolveSteamProtocolLaunch } from "@main/services/steam-integration/steam-protocol-launch";
import { runAchievementMetadataExport } from "@main/services/achievements/metadata-export";
import { parseExecutablePath, readExecutableShortcut } from "../../events/helpers/parse-executable-path";
import { isGamemodeAvailable } from "../is-gamemode-available";
import { isMangohudAvailable } from "../is-mangohud-available";
import { markManagedEpicLaunched, prepareManagedEpicLaunch, cancelManagedEpicLaunch, recordManagedEpicProcess, launchPreparedEpicLinuxGame } from "@main/services/epic/launch";
import { getEpicCloudSaveService } from "@main/services/epic/cloud-saves";
import { isWindowsExecutable, createUmuStatusReporter, LAUNCH_DELAY_IN_MS } from "./launch-game-part-1";
import { prepareSteamCompatibilityForCloudSave, prepareLinuxCompatibilityForLaunch, redirectBlockedCloudSaveLaunch, ManagedEpicLaunchBlockedError, runCommonRedistPreflight } from "./launch-game-part-3";
import { launchAuthenticatedEpicGame, launchResolvedGame } from "./launch-game-part-4";
import type { LaunchGameOptions } from "./launch-game-part-1";
import type { PreparedLinuxCompatibility } from "./launch-game-part-2";

export const launchGameWithCloudSaveChecks = async (
  options: LaunchGameOptions
): Promise<number | null> => {
  const { shop, objectId, executablePath, launchOptions } = options;

  const parsedPath = parseExecutablePath(executablePath);
  const shortcut = readExecutableShortcut(executablePath);

  const gameKey = levelKeys.game(shop, objectId);
  const game = await gamesSublevel.get(gameKey);
  clearCloudSaveLaunchGuard(objectId, shop);

  const steamProtocolLaunch =
    shop === "steam"
      ? await resolveSteamProtocolLaunch(
          objectId,
          parsedPath,
          launchOptions
        ).catch((error) => {
          logger.error("Failed to resolve Steam protocol launch", {
            objectId,
            executablePath: parsedPath,
            error,
          });
          return null;
        })
      : null;

  const userPreferences = await db
    .get<string, UserPreferences | null>(levelKeys.userPreferences, {
      valueEncoding: "json",
    })
    .catch(() => null);

  const useMangohud =
    (userPreferences?.autoRunMangohud === true ||
      game?.autoRunMangohud === true) &&
    isMangohudAvailable();

  const useGamemode =
    (userPreferences?.autoRunGamemode === true ||
      game?.autoRunGamemode === true) &&
    isGamemodeAvailable();

  const steamCompatibilityPrefixPath =
    process.platform === "linux" &&
    isWindowsExecutable(parsedPath) &&
    steamProtocolLaunch
      ? steamProtocolLaunch.compatibilityPrefixPath
      : null;

  const updatedGame = game
    ? await updateGameRecord(gameKey, (currentGame) => ({
        ...updateGameExecutablePath(currentGame, parsedPath),
        launchOptions,
        ...(steamCompatibilityPrefixPath
          ? { winePrefixPath: steamCompatibilityPrefixPath }
          : {}),
      }))
    : null;
  const launchGameRecord = updatedGame ?? game;
  const managedEpic = shop === "epic" && !!launchGameRecord?.epicInstallation;

  clearGameLauncherStatuses(gameKey);
  await WindowManager.createGameLauncherWindow(shop, objectId);

  const shouldRunV2AutomaticSync = await canRunAutomaticCloudSaveSync(
    objectId,
    shop
  );
  let preparedCompatibility: PreparedLinuxCompatibility;
  if (managedEpic) {
    preparedCompatibility = {
      context: null,
      prefixReadyForRestore: true,
      prefixSafeForUpload: true,
      prefixGenerationOverride: undefined,
    };
  } else if (steamCompatibilityPrefixPath) {
    preparedCompatibility = prepareSteamCompatibilityForCloudSave(
      steamCompatibilityPrefixPath
    );
  } else {
    preparedCompatibility = await prepareLinuxCompatibilityForLaunch(
      parsedPath,
      launchGameRecord,
      objectId,
      shop,
      shouldRunV2AutomaticSync || managedEpic
    );
  }
  const {
    context: compatibilityContext,
    prefixReadyForRestore,
    prefixSafeForUpload,
    prefixGenerationOverride,
  } = preparedCompatibility;

  // Returns false when Hydra's pre-launch sync blocked the launch.
  const runHydraPreLaunchSync = async (
    winePrefixPath: string | undefined
  ): Promise<boolean> => {
    const cloudSaveContext = shouldRunV2AutomaticSync
      ? await getCloudSaveGameContext(objectId, shop, {
          executablePath: parsedPath,
          winePrefixPath,
          prefixGenerationOverride,
        }).catch((error: unknown) => {
          logger.error(
            "Failed to resolve cloud save launch environment",
            error
          );
          return null;
        })
      : null;
    const customPathApproval =
      prefixReadyForRestore && cloudSaveContext
        ? await createPendingCloudSaveCustomPathApproval(
            options,
            cloudSaveContext
          ).catch((error: unknown) => {
            logger.error(
              "[Cloud Save] Failed to inspect custom restore destinations",
              error
            );
            return null;
          })
        : null;

    if (customPathApproval) {
      logger.warn(
        "[Cloud Save] Game launch blocked by an unapproved custom restore path",
        {
          shop,
          objectId,
          rawPath: customPathApproval.rawPath,
        }
      );
      redirectBlockedCloudSaveLaunch(
        shop,
        objectId,
        launchGameRecord?.title ?? objectId,
        "openCloudSavePathApproval"
      );
      return false;
    }

    const preLaunchOutcome =
      shouldRunV2AutomaticSync && prefixReadyForRestore
        ? await runAutomaticCloudSaveSyncDetailed(
            objectId,
            shop,
            "pre-launch",
            cloudSaveContext ?? undefined
          )
        : { status: "skipped" as const, result: null };
    const preLaunchResult = preLaunchOutcome.result;
    const hasPreLaunchConflict =
      preLaunchResult?.trigger === "pre-launch" &&
      preLaunchResult.action === "conflict";

    if (shouldRunV2AutomaticSync && !prefixReadyForRestore) {
      logger.warn(
        "[Cloud Save] Pre-launch restore skipped because Wine prefix is invalid",
        { shop, objectId }
      );
    }

    if (
      shouldBlockGameLaunchForCloudSave(
        preLaunchResult,
        preLaunchOutcome.status === "failed"
      )
    ) {
      logger.warn("[Cloud Save] Game launch blocked by pre-launch sync", {
        shop,
        objectId,
        reason: hasPreLaunchConflict ? "conflict" : "restore_failed",
      });
      if (hasPreLaunchConflict) {
        redirectBlockedCloudSaveLaunch(
          shop,
          objectId,
          launchGameRecord?.title ?? objectId,
          "openCloudSaveConflict"
        );
      } else {
        clearCloudSaveLaunchGuard(objectId, shop);
        WindowManager.closeGameLauncherWindow();
      }
      return false;
    }

    if (cloudSaveContext) {
      setCloudSaveLaunchGuard(objectId, shop, {
        environmentId: cloudSaveContext.environmentId,
        baseRemoteHash: preLaunchResult?.remoteHash ?? null,
        uploadAllowed: canCreateCloudSaveUploadGuard(
          prefixSafeForUpload &&
            cloudSaveContext.prefixIdentityMode !== "session",
          cloudSaveContext.environmentId,
          preLaunchResult
        ),
        createdAt: new Date().toISOString(),
      });
    }
    return true;
  };

  if (managedEpic && launchGameRecord) {
    return getEpicCloudSaveService().runLaunchGate(objectId, async () => {
      try {
        const prepared = await prepareManagedEpicLaunch(
          launchGameRecord,
          parsedPath,
          {
            winePrefixPath: compatibilityContext?.winePrefixPath,
            epicSavePolicy: options.epicSavePolicy,
            epicOffline: options.epicOffline,
            epicSkipUpdateCheck:
              options.epicSkipUpdateCheck &&
              !isEpicUpdateInterrupted(
                (await downloadsSublevel.get(gameKey)) ?? null
              ),
            onStatus: createUmuStatusReporter(gameKey),
            // Runs once the Linux prefix exists, so Hydra restores into it and
            // records its upload guard against the prepared environment.
            beforeSaveSync: async (winePrefixPath) => {
              if (!(await runHydraPreLaunchSync(winePrefixPath)))
                throw new ManagedEpicLaunchBlockedError();
            },
          }
        );
        await runCommonRedistPreflight(shop, objectId);
        let pid: number;
        try {
          await markManagedEpicLaunched(prepared.session);
          getEpicCloudSaveService().assertSessionCurrent(prepared.session);
          if (prepared.linuxContext) {
            const handle = await launchPreparedEpicLinuxGame(
              prepared.session,
              prepared.parameters,
              {
                launchOptions,
                useGamemode,
                useMangohud,
                onStatus: createUmuStatusReporter(gameKey),
              }
            );
            pid = handle.pid;
            PowerSaveBlockerManager.markCompatibilityLaunchStarted(gameKey);
          } else {
            pid = await launchAuthenticatedEpicGame(
              prepared.parameters,
              launchOptions
            );
            recordManagedEpicProcess(prepared.session, pid);
          }
        } catch (error) {
          await cancelManagedEpicLaunch(prepared.session);
          throw error;
        }
        launchedGamePids.set(gameKey, pid);
        return pid;
      } catch (error) {
        if (error instanceof ManagedEpicLaunchBlockedError) return null;
        WindowManager.closeGameLauncherWindow();
        // Auth or save preparation failures must never fall through to a raw launch.
        throw error;
      }
    });
  }

  if (
    !(await runHydraPreLaunchSync(
      compatibilityContext?.winePrefixPath ?? undefined
    ))
  )
    return null;

  // Run preflight check for common redistributables (Windows only)
  // Wrapped in try/catch to ensure game launch is never blocked
  await runCommonRedistPreflight(shop, objectId);

  if (updatedGame) {
    void runAchievementMetadataExport(gameKey, updatedGame).catch((error) => {
      logger.error("[launchGame] Achievement metadata export failed", error);
    });
  }

  await new Promise((resolve) => setTimeout(resolve, LAUNCH_DELAY_IN_MS));

  if (steamProtocolLaunch) {
    if (launchOptions?.includes("%command%") || useMangohud || useGamemode) {
      logger.warn(
        "Steam protocol launch delegates command wrappers to Steam settings",
        {
          objectId,
          hasCommandWrapper: launchOptions?.includes("%command%") === true,
          useMangohud,
          useGamemode,
        }
      );
    }

    const dispatchResult = await dispatchSteamProtocolLaunch(
      steamProtocolLaunch,
      (url) => shell.openExternal(url),
      async (compatibilityPrefixPath) => {
        logger.warn("Falling back from Steam protocol launch", {
          objectId,
          executablePath: parsedPath,
          compatibilityPrefixPath,
        });

        return launchResolvedGame(
          gameKey,
          shop,
          objectId,
          parsedPath,
          compatibilityContext,
          launchOptions,
          useMangohud,
          useGamemode,
          shortcut,
          options.extraArgs
        );
      }
    );

    if (dispatchResult.method === "steam") {
      if (steamCompatibilityPrefixPath) {
        PowerSaveBlockerManager.markCompatibilityLaunchStarted(gameKey);
      }
      logger.info("Launched game through Steam protocol", {
        objectId,
        executablePath: parsedPath,
      });
      return null;
    }

    logger.error("Failed to launch game through Steam protocol", {
      objectId,
      executablePath: parsedPath,
      error: dispatchResult.error,
    });
    return dispatchResult.value;
  }

  return launchResolvedGame(
    gameKey,
    shop,
    objectId,
    parsedPath,
    compatibilityContext,
    launchOptions,
    useMangohud,
    useGamemode,
    shortcut,
    options.extraArgs
  );
};
