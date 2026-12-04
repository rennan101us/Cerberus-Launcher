import { spawn } from "node:child_process";
import path from "node:path";
import { emulators, logger } from "@main/services";
import type { EmulatorBinary, EmulatorConfig, EmulatorSystem, Game, GameShop, UserPreferences } from "@types";
import { isGamemodeAvailable } from "../is-gamemode-available";
import { isMangohudAvailable } from "../is-mangohud-available";
import { buildShadps4LaunchArguments } from "@main/services/emulators/shadps4-files";

export class EmulatorNotConfiguredError extends Error {
  code = "EMULATOR_NOT_CONFIGURED" as const;
  system: EmulatorSystem;
  constructor(system: EmulatorSystem) {
    super(`Emulator not configured for system ${system}`);
    this.system = system;
  }
}

export class BiosNotConfiguredError extends Error {
  code = "BIOS_NOT_CONFIGURED" as const;
  system: EmulatorSystem;
  constructor(system: EmulatorSystem) {
    super(`BIOS not configured for system ${system}`);
    this.system = system;
  }
}

export class PkgInstallingError extends Error {
  code = "PKG_INSTALLING" as const;
  system: EmulatorSystem;
  constructor(system: EmulatorSystem) {
    super(`Installing PKG for system ${system}`);
    this.system = system;
  }
}

export class PkgUnreadableError extends Error {
  code = "PKG_UNREADABLE" as const;
  system: EmulatorSystem;
  constructor(system: EmulatorSystem) {
    super(`Could not read PKG title id for system ${system}`);
    this.system = system;
  }
}

export const isPkgPath = (filePath: string): boolean =>
  filePath.toLowerCase().endsWith(".pkg");

export const isMdsPath = (filePath: string): boolean =>
  filePath.toLowerCase().endsWith(".mds");

export const resolvePs2MdsBootTarget = async (mdsPath: string): Promise<string> => {
  const mdf = await emulators.resolveSidecarWithExt(mdsPath, ".mdf");
  if (!mdf) {
    logger.warn("No .mdf sidecar next to .mds, booting the .mds as-is", {
      mdsPath,
    });
    return mdsPath;
  }
  return mdf;
};

export const spawnRpcs3PkgInstall = (
  executableTarget: string,
  pkgPath: string
): void => {
  const child = spawn(executableTarget, ["--installpkg", pkgPath], {
    shell: false,
    detached: true,
    stdio: "ignore",
    cwd: path.dirname(executableTarget),
    env: { ...process.env },
  });
  child.on("error", (error) => {
    logger.error("Failed to spawn RPCS3 for PKG install", error);
  });
  child.unref();
};

export const resolvePs3PkgBootTarget = async (params: {
  executablePath: string;
  executableTarget: string;
  pkgPath: string;
  system: EmulatorSystem;
}): Promise<string> => {
  const { executablePath, executableTarget, pkgPath, system } = params;

  const titleId = await emulators.extractTitleIdFromPkg(pkgPath);
  if (!titleId) {
    throw new PkgUnreadableError(system);
  }

  const installedEboot = emulators.findInstalledPs3GameEboot(
    executablePath,
    titleId
  );
  if (installedEboot) {
    return installedEboot;
  }

  spawnRpcs3PkgInstall(executableTarget, pkgPath);
  throw new PkgInstallingError(system);
};

export interface LaunchClassicsGameOptions {
  shop: GameShop;
  objectId: string;
  discPath: string;
  system: EmulatorSystem;
}

export const buildEmulatorArgs = (
  binary: EmulatorBinary,
  discPath: string,
  executablePath: string
): string[] => {
  switch (binary) {
    case "duckstation":
      return ["-batch", "-fullscreen", "--", discPath];
    case "pcsx2":
      return ["-batch", "-fullscreen", "--", discPath];
    case "rpcs3":
      return ["--no-gui", discPath];
    case "shadps4":
      return buildShadps4LaunchArguments(executablePath, discPath);
    case "ppsspp":
      return ["--pause-menu-exit", "--fullscreen", discPath];
    case "dolphin":
      return ["--batch", "--exec", discPath];
  }
};

export const assertBiosInstalled = async (
  system: EmulatorSystem,
  config: EmulatorConfig
): Promise<void> => {
  if (system !== "ps1" && system !== "ps2") return;

  const biosDir = await emulators.resolveInstalledBiosDir(
    system,
    config.executablePath,
    config.biosPath
  );
  if (!biosDir) {
    throw new BiosNotConfiguredError(system);
  }
  if (biosDir !== config.biosPath) {
    await emulators.updateEmulatorConfig(system, (current) => ({
      ...current,
      biosPath: biosDir,
    }));
  }
};

export const resolveEmulatorWrappers = (
  preferences: UserPreferences | null,
  game: Game | undefined
): string[] => {
  const useMangohud =
    (preferences?.autoRunMangohud === true || game?.autoRunMangohud === true) &&
    isMangohudAvailable();

  const useGamemode =
    (preferences?.autoRunGamemode === true || game?.autoRunGamemode === true) &&
    isGamemodeAvailable();

  return [
    ...(useGamemode ? ["gamemoderun"] : []),
    ...(useMangohud ? ["mangohud"] : []),
  ];
};
