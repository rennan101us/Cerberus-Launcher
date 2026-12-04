import type { ChildProcess } from "node:child_process";
import { gamesSublevel, levelKeys } from "@main/level";
import { EMULATOR_SYSTEMS } from "@shared";
import type { EmulatorSystem, Game, GameShop, RetroArchPlatform } from "@types";
import { trackGamePlaytime } from "../../library-sync";
import { setEmulatorGameRunning } from "../../game-running-state";
import { logger } from "../../logger";
import { startEmulatorSouvenirWatcher, stopEmulatorSouvenirWatcher } from "../emulator-souvenir-watcher";
import { readEmulatorPlaytimeSeconds } from "../playtime-files";
import { findShadps4CorePath, findShadps4CorePid } from "../shadps4-files";
import { startShadps4TrophyWatcher, type Shadps4TrophyWatcher } from "../shadps4-trophy-watcher";
import { startRpcs3TrophyWatcher, type Rpcs3TrophyWatcher } from "../rpcs3-trophy-watcher";
import { launchedGamePids } from "../../launched-game-pids";
import { NativeAddon } from "../../native-addon";
import { type EmulatorSouvenirSession } from "../emulator-souvenir-config";
import { finalizeOrFollowRelaunch } from "./emulator-session-tracker-part-2";

export type EmulatorSessionSystem = EmulatorSystem | RetroArchPlatform;

export const isEmulatorSystem = (
  system: EmulatorSessionSystem
): system is EmulatorSystem =>
  EMULATOR_SYSTEMS.includes(system as EmulatorSystem);

export interface EmulatorSession {
  shop: GameShop;
  objectId: string;
  system: EmulatorSessionSystem;
  executablePath: string;
  sku: string | null;
  beforeTotalSeconds: number | null;
  startedAt: number;
  heartbeat: ReturnType<typeof setInterval> | null;
  child: ChildProcess;
  souvenirSession: EmulatorSouvenirSession | null;
  knownShadps4Pids: Set<number>;
  corePath: string | null;
  corePid: number | null;
  coreWatch: ReturnType<typeof setInterval> | null;
  relaunchWatch: ReturnType<typeof setInterval> | null;
  trophyWatcher: Shadps4TrophyWatcher | Rpcs3TrophyWatcher | null;
}

export const emulatorSessions = new Map<string, EmulatorSession>();

export const PRESENCE_HEARTBEAT_INTERVAL_MS = 60_000;

export const SHADPS4_CORE_POLL_INTERVAL_MS = 2_000;

export const isShadps4ProcessName = (name: string): boolean =>
  name.toLowerCase().includes("shadps4");

export const listShadps4Processes = async () => {
  const processes = await NativeAddon.listProcesses().catch(() => []);
  return processes.filter(({ name }) => isShadps4ProcessName(name));
};

export const listShadps4ProcessIds = async (): Promise<number[]> =>
  (await listShadps4Processes()).map(({ pid }) => pid);

export const isProcessAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export const isRelaunchedProcessRunning = async (pid: number): Promise<boolean> => {
  if (!isProcessAlive(pid)) return false;

  const processes = await NativeAddon.listProcesses().catch(() => []);
  if (processes.length === 0) return true;

  return processes.some(
    (candidate) => candidate.pid === pid && isShadps4ProcessName(candidate.name)
  );
};

export const killRelaunchedProcess = (pid: number): void => {
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    logger.warn("Failed to close relaunched shadPS4 process", error);
  }
};

export const listOtherSessionPids = (session: EmulatorSession): number[] =>
  [...emulatorSessions.values()]
    .filter((otherSession) => otherSession !== session)
    .flatMap(({ child, corePid }) => [child.pid, corePid])
    .filter((pid): pid is number => pid != null);

export const findUnseenShadps4CorePid = async (
  session: EmulatorSession,
  parentPid: number
): Promise<number | null> =>
  findShadps4CorePid(
    await listShadps4Processes(),
    parentPid,
    new Set([...session.knownShadps4Pids, ...listOtherSessionPids(session)]),
    session.corePath
  );

export const adoptShadps4CorePid = (
  gameKey: string,
  session: EmulatorSession,
  corePid: number
): void => {
  session.corePid = corePid;
  session.knownShadps4Pids.add(corePid);
  launchedGamePids.set(gameKey, corePid);
};

export const refreshShadps4CorePid = async (
  gameKey: string,
  session: EmulatorSession,
  launcherPid: number
): Promise<void> => {
  const corePid = await findUnseenShadps4CorePid(session, launcherPid);

  if (emulatorSessions.get(gameKey) !== session || corePid === null) return;
  adoptShadps4CorePid(gameKey, session, corePid);
};

export const sendPresencePing = async (gameKey: string): Promise<void> => {
  const game = await gamesSublevel.get(gameKey);
  if (!game || game.shop === "custom") return;

  await trackGamePlaytime(game, 0, new Date()).catch((error) => {
    logger.error("Failed to send emulator presence ping", error);
  });
};

export const startTrophyWatcher = (
  system: EmulatorSessionSystem,
  gameKey: string,
  executablePath: string,
  discPath: string | undefined
): Shadps4TrophyWatcher | Rpcs3TrophyWatcher | null => {
  if (!discPath) return null;
  if (system === "ps4") {
    return startShadps4TrophyWatcher({ gameKey, executablePath, discPath });
  }
  if (system === "ps3") return startRpcs3TrophyWatcher({ gameKey, discPath });
  return null;
};

export interface StartEmulatorSessionOptions {
  game: Game;
  system: EmulatorSessionSystem;
  executablePath: string;
  sku: string | null;
  child: ChildProcess;
  souvenirSession?: EmulatorSouvenirSession | null;
  existingEmulatorPids?: number[];
  discPath?: string;
}

export const startEmulatorSession = async ({
  game,
  system,
  executablePath,
  sku,
  child,
  souvenirSession = null,
  existingEmulatorPids = [],
  discPath,
}: StartEmulatorSessionOptions): Promise<void> => {
  const gameKey = levelKeys.game(game.shop, game.objectId);

  const before =
    sku && isEmulatorSystem(system)
      ? await readEmulatorPlaytimeSeconds(system, executablePath, sku)
      : null;

  const session: EmulatorSession = {
    shop: game.shop,
    objectId: game.objectId,
    system,
    executablePath,
    sku,
    beforeTotalSeconds: before,
    startedAt: performance.now(),
    heartbeat: null,
    child,
    souvenirSession,
    knownShadps4Pids: new Set([
      ...existingEmulatorPids,
      ...(child.pid ? [child.pid] : []),
    ]),
    corePath: system === "ps4" ? findShadps4CorePath(executablePath) : null,
    corePid: null,
    coreWatch: null,
    relaunchWatch: null,
    trophyWatcher: startTrophyWatcher(
      system,
      gameKey,
      executablePath,
      discPath
    ),
  };

  emulatorSessions.set(gameKey, session);
  const launcherPid = child.pid;
  if (system === "ps4" && launcherPid) {
    launchedGamePids.set(gameKey, launcherPid);
    session.coreWatch = setInterval(() => {
      void refreshShadps4CorePid(gameKey, session, launcherPid);
    }, SHADPS4_CORE_POLL_INTERVAL_MS);
    session.coreWatch.unref?.();
  }
  if (system === "ps3" && launcherPid) {
    launchedGamePids.set(gameKey, launcherPid);
  }
  setEmulatorGameRunning(gameKey);

  if (game.shop !== "custom") {
    void sendPresencePing(gameKey);
    session.heartbeat = setInterval(() => {
      void sendPresencePing(gameKey);
    }, PRESENCE_HEARTBEAT_INTERVAL_MS);
    session.heartbeat.unref?.();
  }

  if (game.shop === "launchbox") {
    const souvenirWatcherToken = {};

    void startEmulatorSouvenirWatcher({
      gameKey,
      game,
      system,
      executablePath,
      processId: child.pid ?? 0,
      watcherToken: souvenirWatcherToken,
      logPath: souvenirSession?.logPath ?? undefined,
      logOffset: souvenirSession?.logOffset ?? undefined,
    })
      .then(() => {
        if (emulatorSessions.get(gameKey) !== session) {
          stopEmulatorSouvenirWatcher(gameKey, souvenirWatcherToken);
        }
      })
      .catch((error) => {
        logger.error("Failed to start emulator souvenir watcher", error);
      });
  }

  const finalize = () => {
    void finalizeOrFollowRelaunch(gameKey, session);
  };

  child.once("exit", finalize);
  child.once("error", finalize);

  if (child.exitCode !== null || child.signalCode !== null) {
    finalize();
  }
};
