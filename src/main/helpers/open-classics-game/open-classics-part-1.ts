import path from "node:path";
import { logger, NativeAddon } from "@main/services";
import type { EmulatorSystem, GameShop, RetroArchPlatform } from "@types";
import { launchRetroArchGame } from "../launch-retroarch-game";

export const codedLaunchError = (
  code: string,
  message: string,
  context: Record<string, unknown>
): Error & { code: string } => {
  logger.error("Failed to launch classics game", { code, ...context });
  return Object.assign(new Error(message), { code });
};

export const resolveDiscBootPath = (
  discPath: string,
  system: EmulatorSystem
): string => (system === "ps4" ? path.join(discPath, "eboot.bin") : discPath);

export const isRpcs3RunningExternally = async (): Promise<number[]> => {
  const procs = await NativeAddon.listProcesses();
  return procs
    .filter((process) => process.name.toLowerCase().includes("rpcs3"))
    .map((process) => process.pid);
};

export const RPCS3_EXIT_POLL_INTERVAL_MS = 100;

export const RPCS3_EXIT_TIMEOUT_MS = 10_000;

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const killPids = (pids: number[], signal: NodeJS.Signals = "SIGTERM"): void => {
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch {
      void 0;
    }
  }
};

export const waitForRpcs3Exit = async (pids: number[]): Promise<boolean> => {
  const start = Date.now();
  while (Date.now() - start < RPCS3_EXIT_TIMEOUT_MS) {
    const alive = await isRpcs3RunningExternally();
    if (!pids.some((pid) => alive.includes(pid))) return true;
    await sleep(RPCS3_EXIT_POLL_INTERVAL_MS);
  }
  return false;
};

export const stopRunningRpcs3 = async (
  objectId: string,
  force: boolean | undefined
) => {
  const running = await isRpcs3RunningExternally();
  if (!running.length) return;

  if (!force) {
    throw codedLaunchError(
      "EMULATOR_ALREADY_RUNNING",
      "EMULATOR_ALREADY_RUNNING: rpcs3 is already running",
      { objectId, system: "ps3", pids: running }
    );
  }

  killPids(running);
  let exited = await waitForRpcs3Exit(running);
  if (!exited) {
    killPids(running, "SIGKILL");
    exited = await waitForRpcs3Exit(running);
  }
  if (!exited) {
    throw codedLaunchError(
      "EMULATOR_ALREADY_RUNNING",
      "EMULATOR_ALREADY_RUNNING: rpcs3 did not exit before relaunch",
      { objectId, system: "ps3", pids: running }
    );
  }
};

export const translateLaunchError = (
  error: unknown,
  objectId: string,
  system: EmulatorSystem
) => {
  const code =
    error && typeof error === "object" && "code" in error ? error.code : null;

  if (code === "EMULATOR_NOT_CONFIGURED") {
    return Object.assign(
      codedLaunchError(
        "EMULATOR_NOT_CONFIGURED",
        `EMULATOR_NOT_CONFIGURED: Emulator not configured for ${system}`,
        { objectId, system }
      ),
      { system }
    );
  }

  if (code === "BIOS_NOT_CONFIGURED") {
    return Object.assign(
      codedLaunchError(
        "BIOS_NOT_CONFIGURED",
        `BIOS_NOT_CONFIGURED: BIOS not configured for ${system}`,
        { objectId, system }
      ),
      { system }
    );
  }

  if (code === "PKG_INSTALLING") {
    logger.info("Installing classics PKG before launch", { objectId, system });
    return Object.assign(
      new Error(`PKG_INSTALLING: Installing PKG for ${system}`),
      { code: "PKG_INSTALLING", system }
    );
  }

  if (code === "PKG_UNREADABLE") {
    return Object.assign(
      codedLaunchError(
        "PKG_UNREADABLE",
        `PKG_UNREADABLE: Could not read PKG title id for ${system}`,
        { objectId, system }
      ),
      { system }
    );
  }

  logger.error("Failed to launch classics game", error);
  return error;
};

export const launchRetroArchWithErrors = async (
  shop: GameShop,
  objectId: string,
  romPath: string,
  platform: RetroArchPlatform
): Promise<void> => {
  const code = (error: unknown) =>
    error && typeof error === "object" && "code" in error ? error.code : null;

  try {
    await launchRetroArchGame({ shop, objectId, romPath, platform });
  } catch (error) {
    if (code(error) === "RETROARCH_NOT_CONFIGURED") {
      throw Object.assign(
        codedLaunchError(
          "RETROARCH_NOT_CONFIGURED",
          `RETROARCH_NOT_CONFIGURED: RetroArch not configured for ${platform}`,
          { objectId, platform }
        ),
        { system: "retroarch" }
      );
    }

    if (code(error) === "CORE_NOT_INSTALLED") {
      throw Object.assign(
        codedLaunchError(
          "CORE_NOT_INSTALLED",
          `CORE_NOT_INSTALLED: Core not installed for ${platform}`,
          { objectId, platform }
        ),
        { system: "retroarch" }
      );
    }

    logger.error("Failed to launch RetroArch game", error);
    throw error;
  }
};
