import { libraryWriteQueue, hasPendingHydraClaim, getEpicLibraryConnectionRevision, getHydraPlaytimeRevision, getCollectionOrderRevision } from "../library-write-queue";
import type { HydraApiAuthContext } from "../../hydra-auth-context";
import type { EpicConnection } from "../../../../types/epic-integration.types";
import type { Game } from "@types";
import { chunk } from "lodash-es";
import { HydraApi, type HydraApiOptions } from "../../hydra-api";
import { db, gamesSublevel, levelKeys } from "@main/level";
import { resolveMissingSteamImport } from "../resolve-library-source";
import { MERGE_WRITE_CHUNK_SIZE, fetchRemoteGames, TARGETED_MERGE_CONCURRENCY } from "./merge-with-remote-games-part-1";
import { mergeRemoteGamesChunk } from "./merge-with-remote-games-part-2";
import type { RemoteGamesMergeProgress } from "./merge-with-remote-games-part-1";

export const hideGamesRemovedFromSteamImport = async (remoteKeys: Set<string>) => {
  const updates = (await gamesSublevel.iterator().all()).flatMap(
    ([key, game]) => {
      const missingImportResolution = resolveMissingSteamImport(
        game,
        remoteKeys.has(key)
      );

      return missingImportResolution
        ? [{ key, game: { ...game, ...missingImportResolution } }]
        : [];
    }
  );

  for (const updatesChunk of chunk(updates, MERGE_WRITE_CHUNK_SIZE)) {
    const batch = db.batch();

    for (const { key, game } of updatesChunk) {
      batch.put(key, game, { sublevel: gamesSublevel });
    }

    await batch.write();
  }
};

export const hasCompletedEpicRemoval = (game: Game) =>
  game.isDeleted === true &&
  game.hasActiveEpicImport === false &&
  game.epicImportScope === undefined &&
  game.epicPlayTimeInMilliseconds === 0;

export const needsEpicOwnerProbe = (
  key: string,
  game: Game,
  remoteKeys: Set<string>
) =>
  game.shop === "epic" &&
  !!game.remoteId &&
  !remoteKeys.has(key) &&
  !hasPendingHydraClaim(key) &&
  (game.unsyncedDeltaPlayTimeInMilliseconds ?? 0) <= 0 &&
  !hasCompletedEpicRemoval(game);

export const reconcileMissingEpicGame = async (
  key: string,
  game: Game,
  remoteKeys: Set<string>,
  context: HydraApiAuthContext | null,
  current: () => boolean,
  networkOptions: Pick<HydraApiOptions, "signal" | "timeout">
) => {
  if (!current()) throw new Error("library-context-changed");
  const local = await gamesSublevel.get(key);
  if (!current()) throw new Error("library-context-changed");
  if (
    !local ||
    local.remoteId !== game.remoteId ||
    !needsEpicOwnerProbe(key, local, remoteKeys)
  )
    return;
  try {
    await HydraApi.get(
      `/profile/games/epic/${encodeURIComponent(game.objectId)}`,
      undefined,
      {
        ...networkOptions,
        ...(context ? { authContext: context } : {}),
        logResponseBody: false,
      }
    );
  } catch (error) {
    if (!current()) throw new Error("library-context-changed");
    if ((error as { response?: { status?: number } }).response?.status !== 404)
      return;
    await libraryWriteQueue.run(async () => {
      const latest = await gamesSublevel.get(key);
      if (
        !current() ||
        !latest ||
        latest.remoteId !== game.remoteId ||
        !needsEpicOwnerProbe(key, latest, remoteKeys)
      )
        return;
      await gamesSublevel.put(key, {
        ...latest,
        remoteId: null,
        epicPlayTimeInMilliseconds: 0,
        hasActiveEpicImport: false,
        epicImportScope: undefined,
        isDeleted: true,
      });
    }, current);
  }
  if (!current()) throw new Error("library-context-changed");
};

export const mergeWithRemoteGamesOnce = async (
  onProgress?: RemoteGamesMergeProgress,
  capturedContext?: HydraApiAuthContext,
  expectedEpicConnectionId?: string,
  connectionCurrent: () => boolean = () => true,
  networkOptions: Pick<HydraApiOptions, "signal" | "timeout"> = {}
) => {
  const context = capturedContext ?? HydraApi.getAuthContext();
  if (!context) return true;

  const revision = getEpicLibraryConnectionRevision();
  const hydraRevision = getHydraPlaytimeRevision();
  const collectionOrderRevision = getCollectionOrderRevision();
  const current = () =>
    HydraApi.isAuthContextCurrent(context) &&
    connectionCurrent() &&
    !networkOptions.signal?.aborted &&
    revision === getEpicLibraryConnectionRevision();
  try {
    if (!current()) return false;
    const canReconcileCustomArtwork =
      HydraApi.isLoggedIn() && HydraApi.hasActiveSubscription();
    const remoteGames = await fetchRemoteGames(context, networkOptions);
    if (!current()) return false;
    let epicConnectionId = expectedEpicConnectionId;
    if (
      !epicConnectionId &&
      remoteGames.some((game) => game.hasActiveEpicImport)
    ) {
      const connection = await HydraApi.get<EpicConnection>(
        "/profile/integrations/epic",
        undefined,
        {
          ...networkOptions,
          ...(context ? { authContext: context } : {}),
          logResponseBody: false,
        }
      );
      if (!connection.connected) return false;
      epicConnectionId = connection.connectionId;
    }
    if (!current()) return false;
    const remoteKeys = new Set(
      remoteGames.map((game) => levelKeys.game(game.shop, game.objectId))
    );
    const candidates = (await gamesSublevel.iterator().all()).filter(
      ([key, game]) => needsEpicOwnerProbe(key, game, remoteKeys)
    );
    if (!current()) return false;
    const total = remoteGames.length + candidates.length;
    let processed = 0;

    onProgress?.(processed, total);

    for (const remoteChunk of chunk(remoteGames, MERGE_WRITE_CHUNK_SIZE)) {
      if (!current()) return false;
      await mergeRemoteGamesChunk(
        remoteChunk,
        canReconcileCustomArtwork,
        context,
        epicConnectionId,
        hydraRevision,
        collectionOrderRevision,
        current
      );
      if (!current()) return false;
      processed += remoteChunk.length;
      onProgress?.(processed, total);
    }

    // Keep installations, but hide games removed by destructive Steam cleanup.
    await libraryWriteQueue.run(
      () => hideGamesRemovedFromSteamImport(remoteKeys),
      current
    );

    if (!current()) return false;
    for (const batch of chunk(candidates, TARGETED_MERGE_CONCURRENCY)) {
      if (!current()) return false;
      const results = await Promise.allSettled(
        batch.map(async ([key, game]) => {
          await reconcileMissingEpicGame(
            key,
            game,
            remoteKeys,
            context,
            current,
            networkOptions
          );
          if (!current()) throw new Error("library-context-changed");
          processed++;
          onProgress?.(processed, total);
        })
      );
      if (!current() || results.some((result) => result.status === "rejected"))
        return false;
    }
    return current();
  } catch {
    // Keep local library available when remote sync fails.
    return false;
  }
};

export const mergeWithRemoteGamesRetrying: typeof mergeWithRemoteGamesOnce = async (
  ...args
) => {
  const revision = getEpicLibraryConnectionRevision();
  const result = await mergeWithRemoteGamesOnce(...args);
  const context = args[1] ?? HydraApi.getAuthContext();
  if (
    !result &&
    revision !== getEpicLibraryConnectionRevision() &&
    (context
      ? HydraApi.isAuthContextCurrent(context)
      : HydraApi.getAuthContext() === null) &&
    (!args[3] || args[3]())
  )
    return mergeWithRemoteGamesOnce(...args);
  return result;
};

export const plainMerges = new Map<
  string,
  { running: Promise<boolean>; next?: Promise<boolean> }
>();

export const plainMergeCompletedAt = new Map<string, number>();

export const getPlainMergeKey = (context: HydraApiAuthContext | undefined) =>
  context
    ? JSON.stringify([context.environment, context.userId, context.generation])
    : "";
