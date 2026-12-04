import type { ChildProcess } from "node:child_process";
import path from "node:path";
import type { Game, RecompilationDetails, RecompilationRef } from "@types";
import { toRecompilationCloudSaveObjectId } from "@shared";
import { gamesSublevel, levelKeys } from "@main/level";
import { canCreateCloudSaveUploadGuard, canRunAutomaticCloudSaveSync, clearCloudSaveLaunchGuard, getCloudSaveGameContext, hasCloudSaveLaunchGuard, runAutomaticCloudSavePostExit, runAutomaticCloudSaveSyncDetailed, setCloudSaveLaunchGuard } from "@main/services/cloud-save";
import { deleteEmulatorGameRunning, deleteRecompilationGameRunning } from "@main/services/game-running-state";
import { HydraApi } from "@main/services/hydra-api";
import { NativeAddon } from "@main/services/native-addon";
import { createGame, trackGamePlaytime } from "@main/services/library-sync";
import { getHydraPlaytimeRevision } from "@main/services/library-sync/library-write-queue";
import { persistGamePlaytime } from "@main/services/process-watcher";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { isRecompilationCloudSaveEnabled } from "../recompilation-features";
import { getRecompilationInstallDirectory } from "../recompilation-paths";
import { type RecompilationTrophyWatcher } from "../recompilation-trophy-watcher";

export const SHOP = "launchbox";

export const PRESENCE_HEARTBEAT_INTERVAL_MS = 60_000;

export const CLOSE_GRACE_PERIOD_MS = 10_000;

export const PORT_PROCESS_POLL_INTERVAL_MS = 2_000;

export interface RecompilationSession {
  ref: RecompilationRef;
  child: ChildProcess;
  startedAt: number;
  heartbeat: ReturnType<typeof setInterval> | null;
  portProcessWatch: ReturnType<typeof setInterval> | null;
  baseGameReady: Promise<void>;
  trophyWatcher: RecompilationTrophyWatcher | null;
}

export const sessions = new Map<string, RecompilationSession>();

export const cloudSaveObjectId = (ref: RecompilationRef) =>
  toRecompilationCloudSaveObjectId(ref.objectId, ref.slug);

export const portKeyOf = (ref: RecompilationRef) =>
  levelKeys.game(SHOP, cloudSaveObjectId(ref));

export const baseKeyOf = (ref: RecompilationRef) => levelKeys.game(SHOP, ref.objectId);

export const prepareRecompilationCloudSave = async (
  ref: RecompilationRef
): Promise<boolean> => {
  if (!(await isRecompilationCloudSaveEnabled())) return true;

  const objectId = cloudSaveObjectId(ref);
  if (!(await canRunAutomaticCloudSaveSync(objectId, SHOP))) return true;

  const context = await getCloudSaveGameContext(objectId, SHOP).catch(
    () => null
  );
  if (!context) return true;

  const outcome = await runAutomaticCloudSaveSyncDetailed(
    objectId,
    SHOP,
    "pre-launch",
    context
  );
  if (outcome.result?.action === "conflict") {
    WindowManager.redirectToMainWindow(
      `recompilation/${ref.objectId}/${ref.slug}?openCloudSaveConflict=1`
    );
    return false;
  }
  if (outcome.result) {
    setCloudSaveLaunchGuard(objectId, SHOP, {
      environmentId: context.environmentId,
      baseRemoteHash: outcome.result.remoteHash ?? null,
      uploadAllowed: canCreateCloudSaveUploadGuard(
        context.prefixIdentityMode !== "session",
        context.environmentId,
        outcome.result
      ),
      createdAt: new Date().toISOString(),
    });
  }
  return true;
};

export const clearRecompilationCloudSaveGuard = (ref: RecompilationRef) =>
  clearCloudSaveLaunchGuard(cloudSaveObjectId(ref), SHOP);

export const fetchBaseGameDetails = (ref: RecompilationRef) =>
  HydraApi.get<RecompilationDetails>(
    `/games/launchbox/${ref.objectId}/recompilations/${ref.slug}`,
    undefined,
    { needsAuth: false }
  )
    .then((details) => details.game)
    .catch(() => null);

export const getOrAddBaseGame = async (ref: RecompilationRef): Promise<Game> => {
  const key = baseKeyOf(ref);
  const existing = await gamesSublevel.get(key);
  if (existing && !existing.isDeleted) {
    if (!existing.remoteId && HydraApi.isLoggedIn()) {
      await createGame(existing).catch(() => {});
    }
    return existing;
  }

  const details = await fetchBaseGameDetails(ref);
  const game: Game = existing
    ? {
        ...existing,
        isDeleted: false,
        addedToLibraryAt: new Date(),
        platform: existing.platform ?? details?.platform ?? null,
      }
    : {
        title: details?.title ?? ref.slug,
        iconUrl: details?.iconUrl ?? null,
        libraryHeroImageUrl: details?.libraryHeroImageUrl ?? null,
        logoImageUrl: details?.logoImageUrl ?? null,
        objectId: ref.objectId,
        shop: SHOP,
        remoteId: null,
        isDeleted: false,
        playTimeInMilliseconds: 0,
        lastTimePlayed: null,
        addedToLibraryAt: new Date(),
        platform: details?.platform ?? null,
        source: "hydra",
      };
  await gamesSublevel.put(key, game);
  WindowManager.sendToAppWindows("on-library-batch-complete");
  if (HydraApi.isLoggedIn()) await createGame(game).catch(() => {});
  return game;
};

export const sendPresencePing = async (baseKey: string) => {
  if (!HydraApi.isLoggedIn()) return;
  const game = await gamesSublevel.get(baseKey);
  if (!game?.remoteId) return;
  await trackGamePlaytime(game, 0, new Date()).catch((error) => {
    logger.error("Failed to send recompilation presence ping", error);
  });
};

export const creditPlaytime = async (baseKey: string, deltaMs: number) => {
  const game = await gamesSublevel.get(baseKey);
  if (!game) return;

  const authContext = HydraApi.getAuthContext();
  const hydraRevision = getHydraPlaytimeRevision(baseKey);
  const deltaToSync = deltaMs + (game.unsyncedDeltaPlayTimeInMilliseconds ?? 0);
  const lastTimePlayed = new Date();

  await persistGamePlaytime(baseKey, { lastTimePlayed }, authContext, deltaMs);
  WindowManager.sendToAppWindows("on-library-batch-complete");

  if (!game.remoteId) {
    await createGame({ ...game, lastTimePlayed }).catch((error) => {
      logger.error(
        "Failed to add the recompilation's game to the profile",
        error
      );
    });
    return;
  }

  await trackGamePlaytime(game, deltaToSync, lastTimePlayed)
    .then(() => {
      WindowManager.sendToAppWindows("on-game-session-synced");
      return persistGamePlaytime(
        baseKey,
        { unsyncedDeltaPlayTimeInMilliseconds: 0 },
        authContext,
        undefined,
        hydraRevision
      );
    })
    .catch((error) => {
      logger.error("Failed to sync recompilation playtime", error);
      return persistGamePlaytime(
        baseKey,
        { unsyncedDeltaPlayTimeInMilliseconds: deltaToSync },
        authContext,
        undefined,
        hydraRevision
      );
    });
};

export const endSession = (session: RecompilationSession) => {
  const portKey = portKeyOf(session.ref);
  sessions.delete(portKey);
  if (session.heartbeat) clearInterval(session.heartbeat);
  if (session.portProcessWatch) clearInterval(session.portProcessWatch);
  deleteEmulatorGameRunning(portKey);
  deleteRecompilationGameRunning(portKey);
  return Math.max(0, performance.now() - session.startedAt);
};

export const finishSession = async (session: RecompilationSession) => {
  const deltaMs = endSession(session);
  const objectId = cloudSaveObjectId(session.ref);

  // Trophy files are cleaned before the cloud backup reads them (SpartanPort
  // backs up trophies.dat).
  await session.baseGameReady;
  await session.trophyWatcher?.finish();

  const backup = hasCloudSaveLaunchGuard(objectId, SHOP)
    ? runAutomaticCloudSavePostExit(objectId, SHOP).catch((error) => {
        logger.error("Failed to sync recompilation save after exit", error);
      })
    : Promise.resolve();

  await creditPlaytime(baseKeyOf(session.ref), deltaMs).catch((error) => {
    logger.error("Failed to save recompilation playtime", error);
  });
  await backup;
};

export const isInsideDirectory = (filePath: string, directory: string) => {
  const relative = path.relative(directory, filePath);
  return (
    relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative)
  );
};

export const listPortProcessIds = async (slug: string) => {
  const installDirectory = await getRecompilationInstallDirectory(slug).catch(
    () => null
  );
  if (!installDirectory) return [];
  const processes = await NativeAddon.listProcesses().catch(() => []);
  return processes
    .filter(({ exe }) => exe && isInsideDirectory(exe, installDirectory))
    .map(({ pid }) => pid);
};

export const followPortProcesses = async (
  session: RecompilationSession,
  finish: () => void
) => {
  const isCurrent = () => sessions.get(portKeyOf(session.ref)) === session;
  if (!isCurrent()) return;
  if ((await listPortProcessIds(session.ref.slug)).length === 0) {
    finish();
    return;
  }
  if (!isCurrent() || session.portProcessWatch) return;
  session.portProcessWatch = setInterval(() => {
    void listPortProcessIds(session.ref.slug).then((pids) => {
      if (pids.length === 0 && isCurrent()) finish();
    });
  }, PORT_PROCESS_POLL_INTERVAL_MS);
  session.portProcessWatch.unref?.();
};
