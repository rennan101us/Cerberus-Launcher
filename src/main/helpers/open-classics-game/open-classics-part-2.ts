import { existsSync } from "node:fs";
import { gamesSublevel, levelKeys } from "@main/level";
import { logger } from "@main/services";
import { WindowManager } from "@main/services/window-manager";
import { HydraApi } from "@main/services/hydra-api";
import { canCreateCloudSaveUploadGuard, canRunAutomaticCloudSaveSync, clearCloudSaveLaunchGuard, getCloudSaveGameContext, runAutomaticCloudSaveSyncDetailed, setCloudSaveLaunchGuard } from "@main/services/cloud-save";
import type { GameShop } from "@types";
import { findSelectedExecutableDisc, findSelectedRecompilationDisc } from "../classics-executable-disc";
import { launchRecompilationDisc } from "../launch-recompilation-disc";
import { launchClassicsGame } from "../launch-classics-game";
import { launchGame } from "../launch-game";
import { platformToRetroArchPlatform } from "../platform-to-retroarch-platform";
import { platformToSystem } from "../platform-to-system";
import { codedLaunchError, launchRetroArchWithErrors, resolveDiscBootPath, stopRunningRpcs3, translateLaunchError } from "./open-classics-part-1";

export const openClassicsGame = async (
  shop: GameShop,
  objectId: string,
  discPath?: string,
  force?: boolean
) => {
  if (shop !== "launchbox") {
    throw new Error("openClassicsGame called for non-launchbox shop");
  }

  const gameKey = levelKeys.game(shop, objectId);
  const game = await gamesSublevel.get(gameKey);
  if (!game) throw new Error(`Game not found: ${gameKey}`);
  clearCloudSaveLaunchGuard(objectId, shop);

  const recompilationDisc = findSelectedRecompilationDisc(
    game.discs,
    discPath,
    game.selectedDiscPath
  );
  if (recompilationDisc?.recompilationSlug) {
    await launchRecompilationDisc(
      objectId,
      recompilationDisc.recompilationSlug
    );
    return;
  }

  const executableDisc = findSelectedExecutableDisc(
    game.discs,
    discPath,
    game.selectedDiscPath
  );
  if (executableDisc) {
    await launchGame({
      shop,
      objectId,
      executablePath: executableDisc.path,
      launchOptions: game.launchOptions ?? null,
    });
    return;
  }

  const prepareCloudSaveBeforeLaunch = async () => {
    if (!(await canRunAutomaticCloudSaveSync(objectId, shop))) return true;
    const context = await getCloudSaveGameContext(objectId, shop).catch(
      () => null
    );
    if (!context) return true;
    const outcome = await runAutomaticCloudSaveSyncDetailed(
      objectId,
      shop,
      "pre-launch",
      context
    );
    if (outcome.result?.action === "conflict") {
      WindowManager.redirectToGameWindow(
        `game/${shop}/${objectId}?${new URLSearchParams({
          title: game.title,
          openCloudSaveConflict: "1",
        })}`
      );
      return false;
    }
    if (
      "errorCode" in outcome &&
      (outcome.errorCode === "cloud_save_retroarch_battery_local_conflict" ||
        outcome.errorCode === "cloud_save_retroarch_legacy_battery_conflict")
    ) {
      WindowManager.redirectToGameWindow(
        `game/${shop}/${objectId}?${new URLSearchParams({
          title: game.title,
          openCloudSaveBatteryConflict:
            outcome.errorCode === "cloud_save_retroarch_battery_local_conflict"
              ? "local"
              : "legacy",
        })}`
      );
      return false;
    }
    if (outcome.result) {
      setCloudSaveLaunchGuard(objectId, shop, {
        environmentId: context.environmentId,
        baseRemoteHash: outcome.result.remoteHash ?? null,
        uploadAllowed: canCreateCloudSaveUploadGuard(
          context.prefixIdentityMode !== "session",
          context.environmentId,
          outcome.result
        ),
        createdAt: new Date().toISOString(),
      });
    }
    return true;
  };

  const retroArchPlatform = platformToRetroArchPlatform(game.platform);
  if (retroArchPlatform) {
    const resolvedRomPath =
      discPath ??
      (game.selectedDiscPath === null
        ? null
        : (game.selectedDiscPath ?? game.discs?.[0]?.path ?? null));
    if (!resolvedRomPath || !existsSync(resolvedRomPath)) {
      throw codedLaunchError(
        "NO_DISC",
        `NO_DISC: No ROM available for game ${objectId}`,
        { objectId, platform: retroArchPlatform, resolvedRomPath }
      );
    }

    if (HydraApi.isLoggedIn() && HydraApi.hasActiveSubscription()) {
      const { materializeRetroArchLocalSaves } = await import(
        "@main/services/cloud-save/retroarch-save-provider"
      );
      try {
        await materializeRetroArchLocalSaves({
          ...game,
          selectedDiscPath: resolvedRomPath,
        });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "cloud_save_retroarch_battery_local_conflict"
        ) {
          WindowManager.redirectToGameWindow(
            `game/${shop}/${objectId}?${new URLSearchParams({
              title: game.title,
              openCloudSaveBatteryConflict: "local",
            })}`
          );
          return;
        }
        if (
          !(error instanceof Error) ||
          error.message !== "cloud_save_user_required"
        ) {
          logger.warn("RetroArch save materialization unavailable", {
            objectId,
            errorCode: error instanceof Error ? error.message : "unknown",
          });
        }
      }
    }

    if (!(await prepareCloudSaveBeforeLaunch())) return;
    try {
      await launchRetroArchWithErrors(
        shop,
        objectId,
        resolvedRomPath,
        retroArchPlatform
      );
    } catch (error) {
      clearCloudSaveLaunchGuard(objectId, shop);
      throw error;
    }
    return;
  }

  const system = platformToSystem(game.platform);
  if (!system) {
    throw codedLaunchError(
      "PLATFORM_UNKNOWN",
      `PLATFORM_UNKNOWN: Unknown platform for game ${objectId}`,
      { objectId, platform: game.platform }
    );
  }

  if (system === "ps4") {
    const { isPs4PkgJobRunningFor } = await import(
      "@main/events/emulators/ps4-pkg-job"
    );
    if (isPs4PkgJobRunningFor(objectId)) {
      throw Object.assign(
        new Error(`PS4_PKG_JOB_RUNNING: ${shop}/${objectId}`),
        { code: "PS4_PKG_JOB_RUNNING" }
      );
    }
  }

  const resolvedDiscPath =
    discPath ?? game.selectedDiscPath ?? game.discs?.[0]?.path ?? null;

  // A PS4 PKG found in the ROM folder has to be extracted before it plays;
  // the renderer asks first and then extracts it.
  if (
    system === "ps4" &&
    resolvedDiscPath?.toLowerCase().endsWith(".pkg") &&
    existsSync(resolvedDiscPath)
  ) {
    throw Object.assign(
      new Error(`PS4_PKG_NEEDS_EXTRACTION: ${shop}/${objectId}`),
      { code: "PS4_PKG_NEEDS_EXTRACTION" }
    );
  }

  if (
    !resolvedDiscPath ||
    !existsSync(resolveDiscBootPath(resolvedDiscPath, system))
  ) {
    throw codedLaunchError(
      "NO_DISC",
      `NO_DISC: No disc available for game ${objectId}`,
      { objectId, system, resolvedDiscPath }
    );
  }

  if (system === "ps3") await stopRunningRpcs3(objectId, force);

  if (!(await prepareCloudSaveBeforeLaunch())) return;

  try {
    await launchClassicsGame({
      shop,
      objectId,
      discPath: resolvedDiscPath,
      system,
    });
  } catch (error) {
    clearCloudSaveLaunchGuard(objectId, shop);
    throw translateLaunchError(error, objectId, system);
  }
};
