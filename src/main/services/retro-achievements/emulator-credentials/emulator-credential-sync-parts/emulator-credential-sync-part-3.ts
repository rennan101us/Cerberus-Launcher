import path from "node:path";
import { logger } from "../../../logger";
import { NativeAddon } from "../../../native-addon";
import { getAllEmulatorConfigs } from "../../../emulators/emulators-repository";
import { getRetroArchConfig } from "../../../retroarch/retroarch-repository";
import { resolveEmulatorExecutableTarget } from "../../../emulators/macos-app-bundle";
import { loadRetroAchievementsEmulatorAccount, type RetroAchievementsEmulatorAccount } from "../../retro-achievements-emulator-account";
import { CREDENTIAL_EMULATORS, BINARY_TO_EMULATOR, EMULATOR_PROCESS_NAMES } from "./emulator-credential-sync-part-1";
import { HANDLERS } from "./emulator-credential-sync-part-2";
import type { CredentialTarget, CredentialEmulator } from "./emulator-credential-sync-part-1";

export const getCredentialTargets = async (): Promise<CredentialTarget[]> => {
  const [emulatorConfigs, retroArchConfig] = await Promise.all([
    getAllEmulatorConfigs(),
    getRetroArchConfig(),
  ]);
  const targets = new Map<CredentialEmulator, string | null>(
    CREDENTIAL_EMULATORS.map((emulator) => [emulator, null])
  );

  for (const config of Object.values(emulatorConfigs)) {
    const emulator = BINARY_TO_EMULATOR[config.binary];
    if (emulator && config.executablePath && !targets.get(emulator)) {
      targets.set(emulator, config.executablePath);
    }
  }

  if (retroArchConfig.executablePath) {
    targets.set("retroarch", retroArchConfig.executablePath);
  }

  return Array.from(targets, ([emulator, executablePath]) => ({
    emulator,
    executablePath: executablePath
      ? (resolveEmulatorExecutableTarget(path.normalize(executablePath)) ??
        executablePath)
      : null,
  }));
};

export const normalizeProcessPath = (value: string) => {
  const normalized = path.normalize(value);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
};

export const isEmulatorRunning = (
  processes: Awaited<ReturnType<typeof NativeAddon.listProcesses>>,
  target: CredentialTarget
) => {
  const executablePath = target.executablePath
    ? normalizeProcessPath(target.executablePath)
    : null;
  const processNames = new Set(
    [
      ...EMULATOR_PROCESS_NAMES[target.emulator],
      ...(target.executablePath ? [path.basename(target.executablePath)] : []),
    ].map((name) => name.toLowerCase())
  );

  return processes.some(
    (runningProcess) =>
      (executablePath &&
        runningProcess.exe &&
        normalizeProcessPath(runningProcess.exe) === executablePath) ||
      processNames.has(runningProcess.name.toLowerCase())
  );
};

export let queue: Promise<void> = Promise.resolve();

export const enqueue = (task: () => Promise<void>) => {
  queue = queue.then(task).catch((error) => {
    logger.error("Failed to update emulator RetroAchievements accounts", error);
  });
  return queue;
};

export const signInEmulator = async (
  target: CredentialTarget,
  account: RetroAchievementsEmulatorAccount,
  processes: Awaited<ReturnType<typeof NativeAddon.listProcesses>>
): Promise<void> => {
  if (isEmulatorRunning(processes, target)) {
    logger.info("Skipped RetroAchievements sign-in for a running emulator", {
      emulator: target.emulator,
    });
    return;
  }

  try {
    const configPath = await HANDLERS[target.emulator].apply(
      target.executablePath,
      account
    );
    if (!configPath) return;

    logger.info("Signed emulator into RetroAchievements", {
      emulator: target.emulator,
      configPath,
    });
  } catch (error) {
    logger.error("Failed to sign emulator into RetroAchievements", {
      emulator: target.emulator,
      error,
    });
  }
};

export const syncRetroAchievementsEmulatorCredentials = (
  only?: CredentialEmulator | null
) =>
  enqueue(async () => {
    if (only === null) return;

    const account = await loadRetroAchievementsEmulatorAccount();
    if (!account) return;

    const targets = (await getCredentialTargets()).filter(
      (target) => !only || target.emulator === only
    );
    if (targets.length === 0) return;

    const processes = await NativeAddon.listProcesses().catch(() => []);
    await Promise.all(
      targets.map((target) => signInEmulator(target, account, processes))
    );
  });
