import fs from "node:fs/promises";
import path from "node:path";
import type { Game } from "@types";
import { Wine } from "../../wine";
import { Umu } from "../../umu";
import { getLegendaryLinuxPythonRunnerPath } from "../../legendary-runtime-paths";
import { hasLinuxPrefixProcesses, type UmuProcessHandle } from "../../umu-supervised-process";
import { EpicManagedError, type EpicManagedTarget } from "../legendary-managed-runtime";
import { EPIC_LINUX_PREPARE_TIMEOUT_MS, EPIC_LINUX_RECEIPT_SCHEMA } from "../linux-runtime-constants";
import { EpicLinuxProtonPathDecoder } from "../linux-runtime-protocol";
import umuMap from "../../../../shared/epic-umu-map.json";
import { assertSignal, pendingPrefixCleanups, resolveEpicLinuxPrefixPath, fileHash, loadReceipt, activePrefixes, prerequisiteHelperPath, writePrivateJson, receiptPath } from "./linux-runtime-part-1";
import { runtimeEnvironment, withEpicLinuxPrefixMutation, selectedProton, protonFingerprint, prefixGeneration, getEpicLinuxPrefixGeneration } from "./linux-runtime-part-2";
import type { PreparedEpicLinuxContext, PreparationOptions } from "./linux-runtime-part-1";

export async function runTool(
  context: PreparedEpicLinuxContext,
  executable: string,
  args: string[],
  options: PreparationOptions & {
    cwd?: string;
    verb?: string;
    captureOutput?: boolean;
    onLine?: (line: string) => void;
    timeoutMs?: number;
    debug?: boolean;
  }
) {
  assertSignal(options.signal);
  const handle = await Umu.launchSupervised({
    executable: context.pythonRunnerPath,
    args: [context.umuBinaryPath, executable, ...args],
    cwd: options.cwd ?? context.winePrefixPath,
    environment: {
      ...process.env,
      ...runtimeEnvironment(context),
      PROTON_VERB: options.verb ?? "waitforexitandrun",
      UMU_LOG: options.debug ? "debug" : "error",
    },
    signal: options.signal,
    captureOutput: options.captureOutput,
    onLine: options.onLine,
    timeoutMs: options.timeoutMs ?? EPIC_LINUX_PREPARE_TIMEOUT_MS,
  });
  try {
    // Observe cancellation/cleanup alongside wrapper exit: failed termination
    // can leave the wrapper alive, so awaiting exited first would never settle.
    const [exit, output] = await Promise.all([
      handle.exited,
      handle.output,
      handle.waitForTreeExit(),
    ]);
    assertSignal(options.signal);
    if (exit.code !== 0 || exit.signal)
      throw new EpicManagedError("compatibility-runtime-download-failed");
    return output;
  } catch (error) {
    try {
      await handle.terminate();
    } catch {
      const pending = pendingPrefixCleanups.get(context.winePrefixPath) ?? {
        handles: new Set<UmuProcessHandle>(),
      };
      pending.handles.add(handle);
      pendingPrefixCleanups.set(context.winePrefixPath, pending);
      throw new EpicManagedError("cleanup-failed");
    }
    throw error;
  }
}

export async function prepareEpicLinuxRuntime(
  game: Game,
  target: EpicManagedTarget,
  options: PreparationOptions & { installPath: string }
): Promise<PreparedEpicLinuxContext> {
  if (
    process.platform !== "linux" ||
    process.arch !== "x64" ||
    target.platform !== "Windows"
  )
    throw new EpicManagedError("unsupported-platform");
  const prefix = await resolveEpicLinuxPrefixPath(
    game,
    target.owner,
    target.artifactId
  );
  return withEpicLinuxPrefixMutation(
    prefix,
    () =>
      prepareUnlocked(
        game,
        target,
        prefix,
        options,
        options.buildVersion ?? null
      ),
    undefined,
    options.signal
  );
}

export async function prepareUnlocked(
  game: Game,
  target: EpicManagedTarget,
  prefix: string,
  options: PreparationOptions,
  buildVersion: string | null = null
): Promise<PreparedEpicLinuxContext> {
  assertSignal(options.signal);
  if (
    typeof options.installPath !== "string" ||
    !path.isAbsolute(options.installPath)
  )
    throw new EpicManagedError("invalid-path");
  const installPath = await fs.realpath(options.installPath).catch(() => {
    throw new EpicManagedError("invalid-path");
  });
  if (!(await fs.stat(installPath)).isDirectory())
    throw new EpicManagedError("invalid-path");
  if (await hasLinuxPrefixProcesses(prefix))
    throw new EpicManagedError("compatibility-prefix-busy");
  const pythonRunnerPath = await getLegendaryLinuxPythonRunnerPath().catch(
    () => {
      throw new EpicManagedError("compatibility-runtime-unavailable");
    }
  );
  const selectedUmu = Umu.getSupervisedRuntime();
  const umuBinaryPath = selectedUmu.binaryPath;
  if ((await fileHash(umuBinaryPath)) !== selectedUmu.sha256)
    throw new EpicManagedError("compatibility-runtime-unavailable");
  const selected = await selectedProton(game);
  const receipt = await loadReceipt(target);
  if (receipt && receipt.winePrefixPath !== prefix) {
    if (!path.isAbsolute(receipt.winePrefixPath))
      throw new EpicManagedError("compatibility-prefix-invalid");
    const previousPrefix = await Wine.resolvePrefixPath(receipt.winePrefixPath);
    if (
      !previousPrefix ||
      activePrefixes.has(previousPrefix) ||
      (await hasLinuxPrefixProcesses(previousPrefix))
    )
      throw new EpicManagedError("compatibility-prefix-busy");
  }
  const key = target.artifactId.toLowerCase();
  const gameId = Object.hasOwn(umuMap.entries, key)
    ? (umuMap.entries as Record<string, string>)[key]
    : "umu-default";
  const hadPrefix = Wine.isPrefixReadyForRestore(prefix);
  const context: PreparedEpicLinuxContext = {
    pythonRunnerPath,
    umuBinaryPath,
    umuVersion: selectedUmu.version,
    umuFingerprint: selectedUmu.sha256,
    installPath,
    protonPath: selected.path,
    protonFingerprint: "",
    winePrefixPath: prefix,
    prefixGeneration: "",
    gameId,
    store: "egs",
    offline: options.offline === true,
  };
  if (context.offline) {
    if (
      !receipt ||
      buildVersion === null ||
      receipt.buildVersion !== buildVersion ||
      receipt.umuVersion !== context.umuVersion ||
      receipt.umuFingerprint !== context.umuFingerprint ||
      receipt.installPath !== context.installPath ||
      receipt.winePrefixPath !== prefix ||
      !hadPrefix ||
      !path.isAbsolute(receipt.protonPath) ||
      (selected.source !== "umu" && selected.path !== receipt.protonPath)
    )
      throw new EpicManagedError("compatibility-runtime-unavailable");
    context.protonPath = await fs.realpath(receipt.protonPath).catch(() => {
      throw new EpicManagedError("compatibility-runtime-unavailable");
    });
    context.protonFingerprint = await protonFingerprint(context.protonPath);
    context.prefixGeneration =
      (await getEpicLinuxPrefixGeneration(prefix)) ?? "";
    if (
      context.protonFingerprint !== receipt.protonFingerprint ||
      context.prefixGeneration !== receipt.prefixGeneration
    )
      throw new EpicManagedError("compatibility-runtime-unavailable");
    return context;
  }
  await fs.mkdir(prefix, { recursive: true, mode: 0o700 });
  options.onStatus?.({ type: "progress", message: null });
  const decoder = new EpicLinuxProtonPathDecoder();
  const helper = prerequisiteHelperPath();
  if (!(await fs.stat(helper).catch(() => null))?.isFile())
    throw new EpicManagedError("compatibility-runtime-unavailable");
  // UMU createprefix intentionally exits 1. A shipped benign PE probe instead
  // proves that prefix initialization and real Windows execution both succeeded.
  await runTool(context, helper, ["--probe"], {
    ...options,
    captureOutput: true,
    debug: true,
    onLine: (line) => decoder.push(`${line}\n`),
  }).catch((error) => {
    if ((error as { code?: string }).code === "cleanup-failed") throw error;
    if (options.signal.aborted)
      throw new EpicManagedError("operation-cancelled");
    throw new EpicManagedError("compatibility-runtime-download-failed");
  });
  const effective = decoder.finish();
  if (!effective)
    throw new EpicManagedError("compatibility-runtime-unavailable");
  context.protonPath = await fs.realpath(effective);
  context.protonFingerprint = await protonFingerprint(context.protonPath);
  context.prefixGeneration = await prefixGeneration(prefix, !hadPrefix);
  assertSignal(options.signal);
  await writePrivateJson(receiptPath(target), {
    schemaVersion: EPIC_LINUX_RECEIPT_SCHEMA,
    umuVersion: context.umuVersion,
    umuFingerprint: context.umuFingerprint,
    artifactId: target.artifactId,
    platform: target.platform,
    buildVersion,
    installPath: context.installPath,
    winePrefixPath: prefix,
    prefixGeneration: context.prefixGeneration,
    protonPath: context.protonPath,
    protonFingerprint: context.protonFingerprint,
    ...(receipt?.prefixGeneration === context.prefixGeneration &&
    receipt.protonFingerprint === context.protonFingerprint &&
    receipt.umuVersion === context.umuVersion &&
    receipt.umuFingerprint === context.umuFingerprint &&
    receipt.buildVersion === buildVersion &&
    receipt.installPath === context.installPath
      ? { prerequisite: receipt.prerequisite }
      : {}),
  });
  options.onStatus?.({ type: "ready" });
  return context;
}
