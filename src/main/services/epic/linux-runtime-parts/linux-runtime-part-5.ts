import { resolveLaunchCommand } from "@main/helpers/resolve-launch-command";
import { parseLaunchOptions } from "@main/events/helpers/parse-launch-options";
import { Umu } from "../../umu";
import { hasLinuxPrefixProcesses, type UmuProcessHandle } from "../../umu-supervised-process";
import { EpicManagedError } from "../legendary-managed-runtime";
import type { EpicLaunchParameters } from "../launch-protocol";
import type { UmuStatusListener } from "../../umu-launch-monitor";
import { observeEpicLinuxLaunch } from "../linux-launch-monitor.js";
import { EPIC_LINUX_PATH_TIMEOUT_MS } from "../linux-runtime-constants";
import { assertSignal, activePrefixes } from "./linux-runtime-part-1";
import { acquireEpicLinuxPrefixSession, protonFingerprint, prefixGeneration, runtimeEnvironment, getEpicLinuxPrefixGeneration } from "./linux-runtime-part-2";
import type { PreparedEpicLinuxContext, EpicLinuxPrefixLease } from "./linux-runtime-part-1";

export async function launchEpicLinuxGame(
  parameters: EpicLaunchParameters,
  context: PreparedEpicLinuxContext,
  options: {
    launchOptions?: string | null;
    useGamemode?: boolean;
    useMangohud?: boolean;
    signal?: AbortSignal;
    onStatus?: UmuStatusListener;
    wasGameDetected?: () => boolean;
    onSpawn?: (handle: UmuProcessHandle) => void;
    lease?: EpicLinuxPrefixLease;
  } = {}
): Promise<UmuProcessHandle> {
  assertSignal(options.signal);
  const lease =
    options.lease ??
    (await acquireEpicLinuxPrefixSession(context, options.signal));
  if (activePrefixes.get(context.winePrefixPath) !== lease.id)
    throw new EpicManagedError("compatibility-prefix-busy");
  let handle: UmuProcessHandle | undefined;
  try {
    if (
      (await protonFingerprint(context.protonPath)) !==
        context.protonFingerprint ||
      (await prefixGeneration(context.winePrefixPath)) !==
        context.prefixGeneration
    )
      throw new EpicManagedError("compatibility-runtime-unavailable");
    const resolved = resolveLaunchCommand({
      baseCommand: context.pythonRunnerPath,
      baseArgs: [
        context.umuBinaryPath,
        parameters.executable,
        ...parameters.args,
      ],
      launchOptions: options.launchOptions,
      wrapperCommands: options.useGamemode ? ["gamemoderun"] : [],
    });
    if (
      parseLaunchOptions(options.launchOptions).some((argument) =>
        /^-+(?:auth_|epic(?:app|env|userid|username|sandboxid|ovt|locale))(?:[^=]*=|$)/i.test(
          argument
        )
      )
    )
      throw new EpicManagedError("invalid-operation");
    assertSignal(options.signal);
    if (activePrefixes.get(context.winePrefixPath) !== lease.id)
      throw new EpicManagedError("compatibility-prefix-busy");
    handle = await Umu.launchSupervised({
      executable: resolved.command,
      args: resolved.args,
      cwd: parameters.workingDirectory,
      environment: {
        ...process.env,
        ...parameters.environment,
        ...resolved.env,
        ...runtimeEnvironment(context),
        ...(options.useMangohud ? { MANGOHUD: "1" } : {}),
      },
      signal: options.signal,
    });
    // Startup observation may reject; publish ownership as soon as spawn succeeds.
    options.onSpawn?.(handle);
    // Keep the lease beyond wrapper exit until the token's whole tree is gone.
    if (!options.lease) {
      const launched = handle;
      void launched.exited
        .then(async () => {
          await launched.waitForTreeExit();
          while (await hasLinuxPrefixProcesses(context.winePrefixPath))
            await new Promise<void>((done) => {
              const timer = setTimeout(done, EPIC_LINUX_PATH_TIMEOUT_MS);
              timer.unref();
            });
        })
        .then(lease.release)
        .catch(() => undefined);
    }
    await observeEpicLinuxLaunch(handle, {
      signal: options.signal,
      onStatus: options.onStatus,
      wasGameDetected: options.wasGameDetected,
      hasGameProcesses: () => hasLinuxPrefixProcesses(context.winePrefixPath),
    });
    return handle;
  } catch (error) {
    // Abort listeners request termination; this boundary must await its proof.
    // The captured handle remains available to the caller if termination fails.
    if (handle) {
      try {
        await handle.terminate();
      } catch {
        throw new EpicManagedError("cleanup-failed");
      }
    }
    if (!options.lease) lease.release();
    if (
      ["operation-cancelled", "cleanup-failed"].includes(
        (error as { code?: string }).code ?? ""
      )
    )
      throw error;
    throw new EpicManagedError("compatibility-launch-failed");
  }
}

export async function openEpicLinuxWinetricks(
  context: PreparedEpicLinuxContext
): Promise<UmuProcessHandle> {
  if (!activePrefixes.has(context.winePrefixPath))
    throw new EpicManagedError("compatibility-prefix-busy");
  if (
    (await getEpicLinuxPrefixGeneration(context.winePrefixPath)) !==
      context.prefixGeneration ||
    (await protonFingerprint(context.protonPath)) !== context.protonFingerprint
  )
    throw new EpicManagedError("compatibility-runtime-unavailable");
  return Umu.launchSupervised({
    executable: context.pythonRunnerPath,
    args: [context.umuBinaryPath, "winetricks", "--gui"],
    cwd: context.winePrefixPath,
    environment: { ...process.env, ...runtimeEnvironment(context) },
  });
}
