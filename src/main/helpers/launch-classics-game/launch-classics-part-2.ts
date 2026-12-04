import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { db, gamesSublevel, levelKeys } from "@main/level";
import { emulators, logger } from "@main/services";
import type { UserPreferences } from "@types";
import { resolveLaunchCommand } from "../resolve-launch-command";
import { spawnDetachedEmulator } from "../spawn-detached-emulator";
import { findFlatpakCommand, resolveFlatpakEmulatorLaunch } from "../flatpak-emulator-launch";
import { prepareEmulatorSouvenirs } from "@main/services/emulators/prepare-emulator-souvenirs";
import { cleanupEmulatorSouvenirSession } from "@main/services/emulators/emulator-souvenir-config";
import { EmulatorNotConfiguredError, assertBiosInstalled, resolveEmulatorWrappers, isPkgPath, resolvePs3PkgBootTarget, isMdsPath, resolvePs2MdsBootTarget, buildEmulatorArgs } from "./launch-classics-part-1";
import type { LaunchClassicsGameOptions } from "./launch-classics-part-1";

export const launchClassicsGame = async (
  options: LaunchClassicsGameOptions
): Promise<void> => {
  const { shop, objectId, discPath, system } = options;

  const config = await emulators.getEmulatorConfig(system);
  if (!config.executablePath || !existsSync(config.executablePath)) {
    throw new EmulatorNotConfiguredError(system);
  }
  const configuredExecutablePath = config.executablePath;

  // DuckStation/PCSX2 silently crash on launch when no BIOS is present, and the
  // emulator is spawned detached with stdio "ignore" so its own error never
  // reaches us. Detect the missing BIOS up front and block the launch instead.
  await assertBiosInstalled(system, config);

  const gameKey = levelKeys.game(shop, objectId);
  const game = await gamesSublevel.get(gameKey);

  const userPreferences = await db
    .get<string, UserPreferences | null>(levelKeys.userPreferences, {
      valueEncoding: "json",
    })
    .catch(() => null);

  const wrapperCommands = resolveEmulatorWrappers(userPreferences, game);

  const selectedDisc = game?.discs?.find((d) => d.path === discPath) ?? null;

  const executablePath = path.normalize(config.executablePath);
  const executableTarget =
    emulators.resolveEmulatorExecutableTarget(executablePath);

  if (!executableTarget || !existsSync(executableTarget)) {
    throw new EmulatorNotConfiguredError(system);
  }

  const resolveBootTarget = async (): Promise<string> => {
    if (system === "ps3" && isPkgPath(discPath)) {
      return resolvePs3PkgBootTarget({
        executablePath: configuredExecutablePath,
        executableTarget,
        pkgPath: discPath,
        system,
      });
    }
    if (config.binary === "pcsx2" && isMdsPath(discPath)) {
      return resolvePs2MdsBootTarget(discPath);
    }
    return discPath;
  };

  const bootTarget = await resolveBootTarget();

  if (game) {
    await gamesSublevel.put(gameKey, {
      ...game,
      selectedDiscPath: discPath,
      lastTimePlayed: new Date(),
    });
  }

  const souvenirSession = game
    ? await prepareEmulatorSouvenirs(system, executableTarget, {
        game,
        bootTarget,
      })
    : null;
  const baseArgs = [
    ...(souvenirSession?.launchArguments ?? []),
    ...buildEmulatorArgs(config.binary, bootTarget, executableTarget),
  ];

  const flatpakLaunch = resolveFlatpakEmulatorLaunch({
    executableTarget,
    args: baseArgs,
    accessiblePaths: [bootTarget],
    flatpakCommand: findFlatpakCommand(),
    homePath: os.homedir(),
  });

  const resolvedLaunchCommand = resolveLaunchCommand({
    baseCommand: flatpakLaunch?.command ?? executableTarget,
    baseArgs: flatpakLaunch?.args ?? baseArgs,
    launchOptions: null,
    wrapperCommands,
  });

  const workingDirectory = path.dirname(executableTarget);

  let sessionStarted = false;

  try {
    const existingEmulatorPids =
      system === "ps4" ? await emulators.listShadps4ProcessIds() : [];

    const processRef = await spawnDetachedEmulator(
      resolvedLaunchCommand,
      workingDirectory,
      () => new EmulatorNotConfiguredError(system)
    );

    if (game) {
      await emulators.startEmulatorSession({
        game,
        system,
        executablePath: config.executablePath,
        sku: selectedDisc?.sku ?? null,
        child: processRef,
        souvenirSession,
        existingEmulatorPids,
        discPath: bootTarget,
      });
      sessionStarted = true;
    }

    processRef.unref();
  } catch (error) {
    if (!sessionStarted) {
      await cleanupEmulatorSouvenirSession(souvenirSession);
    }
    logger.error("Failed to spawn classics emulator", error);
    throw error;
  }
};
