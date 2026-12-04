import fs from "node:fs/promises";
import type { Game } from "@types";
import { levelKeys } from "@main/level";
import { logger } from "../../logger";
import type { EpicSaveSession } from "../cloud-saves";
import { getEpicCloudSaveService } from "../cloud-saves";
import { EPIC_LAUNCH_DETECTION_TIMEOUT_MS } from "../constants.js";
import { EpicManagedProcessTracker, type EpicProcessNode, type EpicLinuxProcessContext } from "../managed-process-tracker.js";
import type { UmuProcessHandle } from "../../umu-supervised-process";
import { managedSessions, preparedResources, finishClosedManagedEpicSession, logPendingEpicCleanup, dependencies, releaseResources } from "./launch-part-1";
import type { ManagedSession } from "./launch-part-1";

export async function markManagedEpicLaunched(session: EpicSaveSession) {
  const key = levelKeys.game("epic", session.objectId);
  const old = managedSessions.get(key);
  if (old) clearTimeout(old.timer);
  await getEpicCloudSaveService().markSessionStarted(session);
  const entry: ManagedSession = {
    session,
    detected: false,
    processObserved: false,
    verifiedPaths: new Set([session.installed.executablePath]),
    resources: preparedResources.get(session),
    timer: setTimeout(() => {
      if (managedSessions.get(key) === entry && !entry.detected) {
        void cancelManagedEpicLaunch(entry.session).catch(() => {
          logger.warn("Epic managed launch cleanup remains pending", {
            objectId: session.objectId,
          });
        });
      }
    }, EPIC_LAUNCH_DETECTION_TIMEOUT_MS),
  };
  managedSessions.set(key, entry);
}

export function recordManagedEpicProcess(
  session: EpicSaveSession,
  pid: number,
  linuxContext?: EpicLinuxProcessContext,
  handle?: UmuProcessHandle
) {
  const entry = managedSessions.get(levelKeys.game("epic", session.objectId));
  if (entry?.session === session) {
    entry.tracker = new EpicManagedProcessTracker(
      pid,
      session.installed.installPath,
      linuxContext
    );
    if (entry.resources) entry.resources.handle = handle;
    logger.info("Epic managed launch process captured", {
      objectId: session.objectId,
      pid,
    });
  }
}

export async function getManagedEpicProcessMatch(
  gameKey: string,
  processes: EpicProcessNode[] | undefined
) {
  const entry = managedSessions.get(gameKey);
  if (!entry) return { managed: false, complete: true, path: null };
  if (entry.closed) {
    // Do not wait for a network upload in the global watcher. Once it settles,
    // later ticks can recover transient local cleanup failures without a timer.
    if (entry.closeUploadFinished)
      void finishClosedManagedEpicSession(gameKey, entry).catch(() =>
        logPendingEpicCleanup(entry)
      );
    return { managed: true, complete: true, path: null };
  }
  if (!processes || !entry.tracker) {
    entry.processObserved = false;
    if (entry.playtime) dependencies?.playtime?.interrupt(entry.playtime);
    return { managed: true, complete: false, path: null };
  }
  const result = await entry.tracker.scan(processes);
  entry.complete = result.complete && result.paths.length === 0;
  for (const candidate of result.paths) entry.verifiedPaths.add(candidate);
  // A verified game process proves active play even when an external overlay
  // prevents the scan from proving that the entire launch tree has closed.
  entry.processObserved = result.paths.length > 0;
  if (entry.disconnected && entry.processObserved) {
    entry.detected = true;
    clearTimeout(entry.timer);
  }
  const processState = `${result.complete}:${result.paths.length}`;
  if (entry.processState !== processState) {
    entry.processState = processState;
    logger.info("Epic managed process observation changed", {
      objectId: entry.session.objectId,
      complete: result.complete,
      verifiedProcesses: result.paths.length,
    });
  }
  if (
    !entry.disconnected &&
    entry.detected &&
    entry.processObserved &&
    !entry.playtime
  )
    entry.playtime = dependencies?.playtime?.begin(
      entry.session.objectId,
      entry.session.target
    );
  if (entry.playtime) {
    if (entry.processObserved) dependencies?.playtime?.observe(entry.playtime);
    else dependencies?.playtime?.interrupt(entry.playtime);
  }
  return {
    managed: true,
    complete: result.complete,
    path: result.paths[0] ?? null,
  };
}

export async function onManagedEpicDetected(
  game: Game,
  actualExecutable: string
) {
  const entry = managedSessions.get(levelKeys.game(game.shop, game.objectId));
  if (!entry || entry.closed || game.shop !== "epic") return false;
  if (!dependencies?.runtime.current(entry.session.target)) return false;
  const executable = await fs.realpath(actualExecutable).catch(() => null);
  if (!executable || !entry.verifiedPaths.has(executable)) return false;
  if (!entry.detected && entry.processObserved)
    entry.playtime = dependencies.playtime?.begin(
      game.objectId,
      entry.session.target
    );
  entry.detected = true;
  logger.info("Epic managed game session detected", {
    objectId: game.objectId,
    reportingPlaytime: !!entry.playtime,
  });
  clearTimeout(entry.timer);
  return true;
}

export function onManagedEpicClosed(game: Game) {
  const key = levelKeys.game(game.shop, game.objectId);
  const entry = managedSessions.get(key);
  if (entry?.closed) return true;
  if (!entry?.detected || (entry.resources && !entry.complete)) return false;
  clearTimeout(entry.timer);
  if (entry.playtime) dependencies?.playtime?.finish(entry.playtime);
  logger.info("Epic managed game session closed", {
    objectId: game.objectId,
    reportingPlaytime: !!entry.playtime,
  });
  // Only a real watcher close owns this upload; the JSON-producing CLI has already exited.
  const closing = entry.disconnected
    ? Promise.resolve(getEpicCloudSaveService().endSession(entry.session))
    : getEpicCloudSaveService().afterClose(entry.session);
  entry.closed = true;
  entry.closeUpload = Promise.resolve(closing)
    .catch(() => {
      logger.warn("Epic save upload remains pending after the game session", {
        objectId: game.objectId,
      });
    })
    .then(() => {
      entry.closeUploadFinished = true;
    });
  void finishClosedManagedEpicSession(key, entry).catch(() =>
    logPendingEpicCleanup(entry)
  );
  return true;
}

export const hasManagedEpicSession = (gameKey: string) =>
  managedSessions.has(gameKey);

export const interruptManagedEpicPlaytime = () => {
  for (const entry of managedSessions.values()) entry.processObserved = false;
  dependencies?.playtime?.interruptAll();
};

export async function cancelManagedEpicLaunch(session: EpicSaveSession) {
  const key = levelKeys.game("epic", session.objectId);
  const entry = managedSessions.get(key);
  if (entry?.session === session && !entry.detected) {
    await releaseResources(session, true);
    clearTimeout(entry.timer);
    getEpicCloudSaveService().endSession(session);
    managedSessions.delete(key);
  } else if (!entry) {
    await releaseResources(session, true);
  }
}
