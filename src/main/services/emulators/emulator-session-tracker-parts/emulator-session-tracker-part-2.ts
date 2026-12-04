import { gamesSublevel } from "@main/level";
import type { Game } from "@types";
import { trackGamePlaytime } from "../../library-sync";
import { deleteEmulatorGameRunning } from "../../game-running-state";
import { logger } from "../../logger";
import { killWindowsProcessTree } from "@main/helpers/kill-windows-process-tree";
import { syncRetroAchievements } from "../../retro-achievements/retro-achievements-sync";
import { stopEmulatorSouvenirWatcher } from "../emulator-souvenir-watcher";
import { WindowManager } from "../../window-manager";
import { hasCloudSaveLaunchGuard, runAutomaticCloudSavePostExit } from "../../cloud-save";
import { updateEmulatorConfig } from "../emulators-repository";
import { readEmulatorPlaytimeSeconds } from "../playtime-files";
import { readShadps4VersionAfterSession } from "../shadps4-files";
import { launchedGamePids } from "../../launched-game-pids";
import { cleanupEmulatorSouvenirSession } from "../emulator-souvenir-config";
import { emulatorSessions, killRelaunchedProcess, findUnseenShadps4CorePid, adoptShadps4CorePid, SHADPS4_CORE_POLL_INTERVAL_MS, isRelaunchedProcessRunning, isEmulatorSystem } from "./emulator-session-tracker-part-1";
import type { EmulatorSession } from "./emulator-session-tracker-part-1";

export const closeEmulatorSession = (gameKey: string): boolean => {
  const session = emulatorSessions.get(gameKey);
  if (!session) return false;

  const { pid } = session.child;

  if (session.relaunchWatch && session.corePid) {
    killRelaunchedProcess(session.corePid);
  } else if (session.system === "ps4" && pid && process.platform === "win32") {
    killWindowsProcessTree(pid, "shadPS4");
    return true;
  }

  try {
    if (pid && process.platform !== "win32") {
      process.kill(-pid, "SIGKILL");
    } else {
      session.child.kill();
    }
  } catch {
    try {
      session.child.kill();
    } catch (error) {
      logger.error("Failed to close emulator session", error);
      return false;
    }
  }

  return true;
};

export const stopAllEmulatorSouvenirCaptureSessions = async () => {
  for (const [gameKey, session] of emulatorSessions) {
    stopEmulatorSouvenirWatcher(gameKey);
    await cleanupEmulatorSouvenirSession(session.souvenirSession);
    session.souvenirSession = null;
  }
};

export const finalizeOrFollowRelaunch = async (
  gameKey: string,
  session: EmulatorSession
): Promise<void> => {
  if (emulatorSessions.get(gameKey) !== session || session.relaunchWatch) {
    return;
  }

  const relaunchedPid =
    session.corePid === null
      ? null
      : await findUnseenShadps4CorePid(session, session.corePid);

  if (emulatorSessions.get(gameKey) !== session || session.relaunchWatch) {
    return;
  }

  if (relaunchedPid === null) {
    await finalizeEmulatorSession(gameKey);
    return;
  }

  if (session.coreWatch) clearInterval(session.coreWatch);
  session.coreWatch = null;
  adoptShadps4CorePid(gameKey, session, relaunchedPid);
  session.relaunchWatch = setInterval(() => {
    void followRelaunchedProcess(gameKey, session, relaunchedPid);
  }, SHADPS4_CORE_POLL_INTERVAL_MS);
  session.relaunchWatch.unref?.();
};

export const followRelaunchedProcess = async (
  gameKey: string,
  session: EmulatorSession,
  relaunchedPid: number
): Promise<void> => {
  if (await isRelaunchedProcessRunning(relaunchedPid)) return;
  if (!session.relaunchWatch) return;

  clearInterval(session.relaunchWatch);
  session.relaunchWatch = null;
  await finalizeOrFollowRelaunch(gameKey, session);
};

export const refreshShadps4DetectedVersion = async (
  executablePath: string
): Promise<void> => {
  const detectedVersion = readShadps4VersionAfterSession(executablePath);
  if (!detectedVersion) return;

  await updateEmulatorConfig("ps4", (current) =>
    current.executablePath === executablePath
      ? { ...current, detectedVersion }
      : current
  ).catch((error) => {
    logger.warn("Failed to store shadPS4 version", error);
  });
};

export const resolveSessionPlaytimeSeconds = async (
  session: EmulatorSession
): Promise<number> => {
  let deltaSeconds = 0;
  if (session.sku && isEmulatorSystem(session.system)) {
    const after = await readEmulatorPlaytimeSeconds(
      session.system,
      session.executablePath,
      session.sku
    );
    const before = session.beforeTotalSeconds;
    if (after !== null && before === null && after > 0) {
      deltaSeconds = after;
    } else if (after !== null && before !== null && after > before) {
      deltaSeconds = after - before;
    }
  }

  return deltaSeconds > 0
    ? deltaSeconds
    : Math.max(0, (performance.now() - session.startedAt) / 1000);
};

export const finalizeEmulatorSession = async (gameKey: string): Promise<void> => {
  const session = emulatorSessions.get(gameKey);
  if (!session) return;
  emulatorSessions.delete(gameKey);
  deleteEmulatorGameRunning(gameKey);
  if (session.heartbeat) clearInterval(session.heartbeat);
  if (session.coreWatch) clearInterval(session.coreWatch);
  if (session.relaunchWatch) clearInterval(session.relaunchWatch);
  stopEmulatorSouvenirWatcher(gameKey);
  if (session.system === "ps4" || session.system === "ps3") {
    launchedGamePids.delete(gameKey);
  }
  const trophyWatcherFinished = session.trophyWatcher?.finish();
  await cleanupEmulatorSouvenirSession(session.souvenirSession);

  const game = await gamesSublevel.get(gameKey);
  if (!game) return;

  const deltaMs = (await resolveSessionPlaytimeSeconds(session)) * 1000;
  const updated: Game = {
    ...game,
    playTimeInMilliseconds: (game.playTimeInMilliseconds ?? 0) + deltaMs,
    lastTimePlayed: new Date(),
  };

  await gamesSublevel.put(gameKey, updated);
  await trophyWatcherFinished;

  if (session.system === "ps4") {
    await refreshShadps4DetectedVersion(session.executablePath);
  }

  if (game.shop === "custom") return;

  const pendingDelta =
    deltaMs + (game.unsyncedDeltaPlayTimeInMilliseconds ?? 0);

  trackGamePlaytime(updated, pendingDelta, updated.lastTimePlayed!)
    .then(() => {
      WindowManager.sendToAppWindows("on-game-session-synced");
      return gamesSublevel.put(gameKey, {
        ...updated,
        unsyncedDeltaPlayTimeInMilliseconds: 0,
      });
    })
    .catch((error) => {
      logger.error("Failed to sync emulator playtime", error);
      return gamesSublevel.put(gameKey, {
        ...updated,
        unsyncedDeltaPlayTimeInMilliseconds: pendingDelta,
      });
    });

  if (game.shop === "launchbox") {
    if (hasCloudSaveLaunchGuard(game.objectId, game.shop)) {
      void runAutomaticCloudSavePostExit(game.objectId, game.shop).catch(
        (error) => {
          logger.error("Failed to sync emulator save after exit", error);
        }
      );
    }
    syncRetroAchievements({
      objectId: game.objectId,
      shop: game.shop,
    })
      .then((result) => {
        if (!result.didChange) return;

        WindowManager.mainWindow?.webContents.send(
          `on-update-achievements-${game.objectId}-${game.shop}`,
          result.achievements
        );
      })
      .catch((error) => {
        logger.error("Failed to sync RetroAchievements on session end", error);
      });
  }
};
