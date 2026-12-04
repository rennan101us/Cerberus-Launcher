import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Game } from "@types";
import { Wine } from "../../wine";
import { Umu } from "../../umu";
import { hasLinuxPrefixProcesses } from "../../umu-supervised-process";
import { EpicManagedError } from "../legendary-managed-runtime";
import { EPIC_LINUX_PREFIX_ID_FILE } from "../linux-runtime-constants";
import { epicLinuxDigest } from "../linux-runtime-protocol";
import { preferences, resolveEpicLinuxPrefixPath, fileHash, privateJson, writePrivateJson, pendingPrefixCleanups, serializePrefix, activePrefixes, assertSignal } from "./linux-runtime-part-1";
import type { EpicLinuxPrefixLease, PreparedEpicLinuxContext } from "./linux-runtime-part-1";

export async function selectedProton(game: Game) {
  if (game.protonPath && Umu.isValidProtonPath(game.protonPath))
    return {
      path: await fs.realpath(game.protonPath),
      source: "game" as const,
    };
  const configured = await preferences();
  if (
    configured?.defaultProtonPath &&
    Umu.isValidProtonPath(configured.defaultProtonPath)
  )
    return {
      path: await fs.realpath(configured.defaultProtonPath),
      source: "global" as const,
    };
  return { path: "UMU-Proton", source: "umu" as const };
}

export async function getEpicLinuxCompatibility(game: Game) {
  if (!game.epicInstallation)
    throw new EpicManagedError("installation-missing");
  const selected = await selectedProton(game);
  return {
    winePrefixPath: await resolveEpicLinuxPrefixPath(
      game,
      game.epicInstallation.owner,
      game.epicInstallation.artifactId
    ),
    protonName:
      selected.source === "umu" ? "UMU-Proton" : path.basename(selected.path),
    protonSource: selected.source,
  };
}

export async function protonFingerprint(directory: string) {
  const real = await fs.realpath(directory);
  if (!Umu.isValidProtonPath(real))
    throw new EpicManagedError("compatibility-runtime-unavailable");
  return epicLinuxDigest([
    real,
    await fileHash(path.join(real, "proton")),
    await fileHash(path.join(real, "toolmanifest.vdf")),
  ]);
}

export async function prefixGeneration(prefix: string, forceNew = false) {
  if (!Wine.isPrefixReadyForRestore(prefix))
    throw new EpicManagedError("compatibility-prefix-invalid");
  const info = await fs.stat(prefix);
  const identity = `${info.dev}:${info.ino}:${info.birthtimeMs}`;
  const marker = path.join(prefix, EPIC_LINUX_PREFIX_ID_FILE);
  try {
    const stored = (await privateJson(marker)) as {
      generation?: string;
      identity?: string;
    };
    if (
      !forceNew &&
      stored.identity === identity &&
      typeof stored.generation === "string" &&
      /^[a-f0-9-]{36}$/.test(stored.generation)
    )
      return stored.generation;
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== "ENOENT" &&
      !(error instanceof SyntaxError)
    )
      throw error;
  }
  const generation = randomUUID();
  await writePrivateJson(marker, { generation, identity });
  return generation;
}

export async function getEpicLinuxPrefixGeneration(
  prefix: string
): Promise<string | null> {
  if (!Wine.isPrefixReadyForRestore(prefix)) return null;
  try {
    const info = await fs.stat(prefix);
    const value = (await privateJson(
      path.join(prefix, EPIC_LINUX_PREFIX_ID_FILE)
    )) as { identity?: string; generation?: string };
    return value.identity === `${info.dev}:${info.ino}:${info.birthtimeMs}` &&
      typeof value.generation === "string"
      ? value.generation
      : null;
  } catch {
    return null;
  }
}

export async function retryPrefixCleanup(prefix: string) {
  const pending = pendingPrefixCleanups.get(prefix);
  if (!pending) return;
  pending.retry ??= (async () => {
    while (pending.handles.size) {
      await Promise.all(
        [...pending.handles].map(async (handle) => {
          await handle.terminate();
          pending.handles.delete(handle);
        })
      );
    }
    pending.release?.();
    pendingPrefixCleanups.delete(prefix);
  })().catch(() => {
    pending.retry = undefined;
    throw new EpicManagedError("cleanup-failed");
  });
  return pending.retry;
}

export async function retryEpicLinuxCleanup(prefix?: string) {
  const prefixes = prefix ? [prefix] : [...pendingPrefixCleanups.keys()];
  const results = await Promise.allSettled(
    prefixes.map((value) =>
      serializePrefix(value, new AbortController().signal, () =>
        retryPrefixCleanup(value)
      )
    )
  );
  if (results.some((result) => result.status === "rejected"))
    throw new EpicManagedError("cleanup-failed");
}

export async function reservePrefix(prefix: string): Promise<EpicLinuxPrefixLease> {
  await retryPrefixCleanup(prefix);
  if (activePrefixes.has(prefix))
    throw new EpicManagedError("compatibility-prefix-busy");
  const id = randomUUID();
  // Reserve synchronously before checking /proc so competing callers cannot pass.
  activePrefixes.set(prefix, id);
  const release = () => {
    if (activePrefixes.get(prefix) === id) activePrefixes.delete(prefix);
  };
  try {
    if (await hasLinuxPrefixProcesses(prefix))
      throw new EpicManagedError("compatibility-prefix-busy");
    return { id, release };
  } catch (error) {
    release();
    throw error;
  }
}

export async function acquireEpicLinuxPrefixSession(
  context: PreparedEpicLinuxContext,
  signal = new AbortController().signal
): Promise<EpicLinuxPrefixLease> {
  return serializePrefix(context.winePrefixPath, signal, async () => {
    const lease = await reservePrefix(context.winePrefixPath);
    try {
      assertSignal(signal);
      return lease;
    } catch (error) {
      lease.release();
      throw error;
    }
  });
}

export async function withEpicLinuxPrefixMutation<T>(
  prefix: string,
  task: () => Promise<T>,
  allowedLeaseId?: string,
  signal = new AbortController().signal
): Promise<T> {
  return serializePrefix(prefix, signal, async () => {
    if (allowedLeaseId) {
      if (activePrefixes.get(prefix) !== allowedLeaseId)
        throw new EpicManagedError("compatibility-prefix-busy");
      return task();
    }
    const lease = await reservePrefix(prefix);
    try {
      assertSignal(signal);
      return await task();
    } finally {
      const cleanup = pendingPrefixCleanups.get(prefix);
      if (cleanup) cleanup.release = lease.release;
      else lease.release();
    }
  });
}

export function runtimeEnvironment(
  context: Pick<
    PreparedEpicLinuxContext,
    "winePrefixPath" | "protonPath" | "gameId" | "offline" | "installPath"
  >
) {
  return {
    WINEPREFIX: context.winePrefixPath,
    PROTONPATH: context.protonPath,
    STORE: "egs",
    GAMEID: context.gameId,
    STEAM_COMPAT_INSTALL_PATH: context.installPath,
    PROTON_VERB: "waitforexitandrun",
    PROTON_LOG: "0",
    PROTON_DUMP_DEBUG_COMMANDS: "0",
    UMU_LOG: "error",
    UMU_RUNTIME_UPDATE: context.offline ? "0" : "1",
    // UMU 1.4.4 tests truthiness: "0" suppresses both Zenity and Python download.
    UMU_ZENITY: "",
    UMU_NO_PROTON: "0",
    UMU_NO_RUNTIME: "0",
    UMU_CONTAINER_NSENTER: "0",
    LEGENDARY_WRAPPER_EXE: "",
  };
}
