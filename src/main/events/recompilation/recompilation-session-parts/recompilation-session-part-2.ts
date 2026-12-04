import type { ChildProcess } from "node:child_process";
import type { RecompilationRef } from "@types";
import { gamesSublevel } from "@main/level";
import { setEmulatorGameRunning, setRecompilationGameRunning } from "@main/services/game-running-state";
import { HydraApi } from "@main/services/hydra-api";
import { persistGamePlaytime } from "@main/services/process-watcher";
import { logger } from "@main/services/logger";
import { killWindowsProcessTree } from "@main/helpers/kill-windows-process-tree";
import { startRecompilationTrophyWatcher } from "../recompilation-trophy-watcher";
import { portKeyOf, baseKeyOf, getOrAddBaseGame, sessions, finishSession, followPortProcesses, sendPresencePing, PRESENCE_HEARTBEAT_INTERVAL_MS, listPortProcessIds, CLOSE_GRACE_PERIOD_MS, endSession } from "./recompilation-session-part-1";
import type { RecompilationSession } from "./recompilation-session-part-1";

export const startRecompilationSession = async (
  ref: RecompilationRef,
  child: ChildProcess
) => {
  const portKey = portKeyOf(ref);
  const baseKey = baseKeyOf(ref);

  const session: RecompilationSession = {
    ref,
    child,
    startedAt: performance.now(),
    heartbeat: null,
    portProcessWatch: null,
    trophyWatcher: null,
    baseGameReady: getOrAddBaseGame(ref)
      .then(() => undefined)
      .catch((error) => {
        logger.error(
          "Failed to add the recompilation's game to the library",
          error
        );
      }),
  };
  sessions.set(portKey, session);
  setEmulatorGameRunning(portKey);
  setRecompilationGameRunning(portKey, baseKey, ref.slug);
  // Started before the wait for the library, so a port that exits right away
  // still has its trophies read when the session finishes.
  session.trophyWatcher = startRecompilationTrophyWatcher(ref, baseKey);

  const finish = () => {
    if (sessions.get(portKey) !== session) return;
    void finishSession(session);
  };
  const finishAfterPortProcesses = () => {
    void followPortProcesses(session, finish);
  };
  child.once("exit", finishAfterPortProcesses);
  child.once("error", finish);
  if (child.exitCode !== null || child.signalCode !== null) {
    finishAfterPortProcesses();
  }

  await session.baseGameReady;
  if (sessions.get(portKey) !== session) return;

  void sendPresencePing(baseKey);
  session.heartbeat = setInterval(() => {
    void sendPresencePing(baseKey);
  }, PRESENCE_HEARTBEAT_INTERVAL_MS);
  session.heartbeat.unref?.();
};

export const isRecompilationRunning = (ref: RecompilationRef) =>
  sessions.has(portKeyOf(ref));

export const listRunningRecompilationSlugs = (objectId: string) =>
  [...sessions.values()]
    .filter((session) => session.ref.objectId === objectId)
    .map((session) => session.ref.slug);

export const findRunningRecompilation = (objectId: string) =>
  [...sessions.values()].find((session) => session.ref.objectId === objectId)
    ?.ref ?? null;

export const forgetRunningRecompilationTrophies = async (objectId: string) => {
  await Promise.all(
    [...sessions.values()]
      .filter((session) => session.ref.objectId === objectId)
      .map((session) => session.trophyWatcher?.forget())
  );
};

export const signalProcessGroup = (pid: number, signal: NodeJS.Signals) => {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
};

export const killPortProcessTree = (pid: number) => {
  killWindowsProcessTree(pid, "recompilation");
  return true;
};

export const closePortProcesses = async (slug: string) => {
  for (const pid of await listPortProcessIds(slug)) {
    if (process.platform === "win32") {
      killPortProcessTree(pid);
    } else {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // It already exited.
      }
    }
  }
};

export const closeRecompilation = (ref: RecompilationRef) => {
  const session = sessions.get(portKeyOf(ref));
  if (!session) return false;

  if (session.child.exitCode !== null || session.child.signalCode !== null) {
    void closePortProcesses(ref.slug);
    return true;
  }

  const { pid } = session.child;
  if (!pid) return session.child.kill();
  if (process.platform === "win32") return killPortProcessTree(pid);
  if (!signalProcessGroup(pid, "SIGTERM")) return session.child.kill();

  setTimeout(
    () => signalProcessGroup(pid, "SIGKILL"),
    CLOSE_GRACE_PERIOD_MS
  ).unref();
  return true;
};

export const saveRecompilationPlaytimeOnQuit = async () => {
  await Promise.all(
    Array.from(sessions.values(), async (session) => {
      const deltaMs = endSession(session);
      // The port keeps running after the Hydra quits: the last trophy read
      // runs now, and a clean-up after a reset waits for the next launch.
      await session.trophyWatcher?.finish(false).catch((error) => {
        logger.error("Failed to finish the port trophy watcher", error);
      });
      const baseKey = baseKeyOf(session.ref);
      const game = await gamesSublevel.get(baseKey);
      if (!game) return;
      await persistGamePlaytime(
        baseKey,
        {
          lastTimePlayed: new Date(),
          unsyncedDeltaPlayTimeInMilliseconds:
            deltaMs + (game.unsyncedDeltaPlayTimeInMilliseconds ?? 0),
        },
        HydraApi.getAuthContext(),
        deltaMs
      );
    })
  );
};
