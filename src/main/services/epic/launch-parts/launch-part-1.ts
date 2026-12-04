import type { Game } from "@types";
import { logger } from "../../logger";
import type { EpicCloudSaveDependencies, EpicSaveSession } from "../cloud-saves";
import { EpicSaveFailure } from "../cloud-save-protocol.js";
import { type EpicLaunchParameters } from "../launch-protocol.js";
import { EpicManagedProcessTracker } from "../managed-process-tracker.js";
import type { PreparedEpicLinuxContext, EpicLinuxPrefixLease } from "../linux-runtime";
import type { UmuProcessHandle } from "../../umu-supervised-process";
import { type EpicOwnershipToken } from "../ownership-token.js";
import type { UmuStatusListener } from "../../umu-launch-monitor";
import type { EpicPlaytimeReporter, EpicPlaytimeSession } from "../playtime-reporter";
import { prepareLaunch } from "./launch-part-2";

export interface ManagedSession {
  session: EpicSaveSession;
  detected: boolean;
  timer: ReturnType<typeof setTimeout>;
  tracker?: EpicManagedProcessTracker;
  verifiedPaths: Set<string>;
  processObserved: boolean;
  processState?: string;
  playtime?: EpicPlaytimeSession;
  resources?: LaunchResources;
  disconnected?: boolean;
  complete?: boolean;
  closed?: boolean;
  closeUpload?: Promise<void>;
  closeUploadFinished?: boolean;
  cleanupFailureLogged?: boolean;
}

export interface LaunchResources {
  linuxContext: PreparedEpicLinuxContext;
  lease: EpicLinuxPrefixLease;
  token?: EpicOwnershipToken;
  handle?: UmuProcessHandle;
  controller: AbortController;
  spawnPromise?: Promise<UmuProcessHandle>;
  spawnPending?: boolean;
  releasePromise?: Promise<void>;
}

export const preparedResources = new Map<EpicSaveSession, LaunchResources>();

export const preparations = new Map<AbortController, Promise<unknown>>();

export async function releaseResources(session: EpicSaveSession, terminate = false) {
  const resources = preparedResources.get(session);
  if (!resources) return;
  if (resources.releasePromise !== undefined) return resources.releasePromise;
  resources.releasePromise = (async () => {
    if (terminate || !resources.handle) resources.controller.abort();
    if (resources.spawnPromise !== undefined) {
      try {
        resources.handle = await resources.spawnPromise;
      } catch (error) {
        if (
          (error as { code?: string }).code === "cleanup-failed" &&
          !resources.handle
        )
          throw error;
      }
    }
    // A failed termination must retain the prefix lease and ownership token.
    if ((terminate || resources.controller.signal.aborted) && resources.handle)
      await resources.handle.terminate();
    const runtime = await import("../linux-runtime");
    await runtime.retryEpicLinuxCleanup(resources.linuxContext.winePrefixPath);
    await resources.token?.dispose();
    resources.lease.release();
    preparedResources.delete(session);
  })().catch(() => {
    resources.releasePromise = undefined;
    throw new EpicSaveFailure("cleanup-failed");
  });
  return resources.releasePromise;
}

export const managedSessions = new Map<string, ManagedSession>();

export async function finishClosedManagedEpicSession(
  gameKey: string,
  entry: ManagedSession
) {
  if (!entry.closed) return;
  await entry.closeUpload;
  await releaseResources(entry.session);
  if (managedSessions.get(gameKey) === entry) managedSessions.delete(gameKey);
}

export function logPendingEpicCleanup(entry: ManagedSession) {
  if (entry.cleanupFailureLogged) return;
  entry.cleanupFailureLogged = true;
  logger.warn("Epic session resource cleanup remains pending", {
    objectId: entry.session.objectId,
  });
}

export type EpicLaunchDependencies = EpicCloudSaveDependencies & {
  playtime?: EpicPlaytimeReporter;
};

export let dependencies: EpicLaunchDependencies | null = null;

export const configureEpicLaunch = (value: EpicLaunchDependencies) => {
  dependencies = value;
};

export function prepareManagedEpicLaunch(
  game: Game,
  actualExecutable: string,
  options: {
    winePrefixPath?: string | null;
    epicSavePolicy?: "local-once";
    epicOffline?: boolean;
    epicSkipUpdateCheck?: boolean;
    onStatus?: UmuStatusListener;
    /** Called with the prepared prefix right before Epic's own save sync. */
    beforeSaveSync?: (winePrefixPath: string | undefined) => Promise<void>;
  } = {}
): Promise<{
  parameters: EpicLaunchParameters;
  session: EpicSaveSession;
  linuxContext?: PreparedEpicLinuxContext;
  linuxLease?: EpicLinuxPrefixLease;
}> {
  const controller = new AbortController();
  const operation = Promise.resolve().then(() =>
    prepareLaunch(game, actualExecutable, options, controller)
  );
  preparations.set(controller, operation);
  void operation
    .finally(() => preparations.delete(controller))
    .catch(() => undefined);
  return operation;
}
