import { libraryWriteQueue, getCollectionOrderRevision } from "../library-write-queue";
import type { Game } from "@types";
import { chunk } from "lodash-es";
import { HydraApi } from "../../hydra-api";
import { gamesSublevel, levelKeys } from "@main/level";
import { mergeImportedProfileGame, type ImportedProfileGame } from "../merge-imported-profile-game";
import { plainMerges, plainMergeCompletedAt, mergeWithRemoteGamesOnce, mergeWithRemoteGamesRetrying, getPlainMergeKey } from "./merge-with-remote-games-part-3";
import { TARGETED_MERGE_CONCURRENCY } from "./merge-with-remote-games-part-1";

export const startPlainMerge = (key: string, run: () => Promise<boolean>) => {
  const merge = { running: run() };
  plainMerges.set(key, merge);
  const settle = () => {
    if (plainMerges.get(key) === merge) plainMerges.delete(key);
  };
  void merge.running.then((merged) => {
    if (merged) plainMergeCompletedAt.set(key, Date.now());
    settle();
  }, settle);
  return merge.running;
};

export const mergeWithRemoteGames: typeof mergeWithRemoteGamesOnce = (
  ...args
) => {
  const [onProgress, capturedContext, ...options] = args;
  if (onProgress || options.some((option) => option !== undefined))
    return mergeWithRemoteGamesRetrying(...args);

  const context = capturedContext ?? HydraApi.getAuthContext() ?? undefined;
  const key = getPlainMergeKey(context);
  const run = () => mergeWithRemoteGamesRetrying(undefined, context);
  const merge = plainMerges.get(key);
  if (!merge) return startPlainMerge(key, run);

  // A caller arriving mid-run must see data newer than its request, so it waits for one follow-up.
  merge.next ??= merge.running.then(
    () => startPlainMerge(key, run),
    () => startPlainMerge(key, run)
  );
  return merge.next;
};

export const mergeWithRemoteGamesUnlessFresh = (maxAgeMs: number) => {
  const key = getPlainMergeKey(HydraApi.getAuthContext() ?? undefined);
  const completedAt = plainMergeCompletedAt.get(key);
  if (
    !plainMerges.has(key) &&
    completedAt !== undefined &&
    Date.now() - completedAt < maxAgeMs
  ) {
    return Promise.resolve(true);
  }
  return mergeWithRemoteGames();
};

export const mergeImportedProfileGameChunk = async (
  shop: Game["shop"],
  objectIds: string[],
  collectionOrderRevision: number
) => {
  const remoteGames = await Promise.all(
    objectIds.map(async (objectId) => {
      try {
        const remoteGame = await HydraApi.get<ImportedProfileGame>(
          `/profile/games/${encodeURIComponent(shop)}/${encodeURIComponent(objectId)}`
        );

        if (remoteGame.shop !== shop || remoteGame.objectId !== objectId) {
          return null;
        }

        return remoteGame;
      } catch {
        return null;
      }
    })
  );
  const fetchedGames = remoteGames.filter(
    (remoteGame): remoteGame is ImportedProfileGame => remoteGame !== null
  );
  if (fetchedGames.length === 0) return;

  await libraryWriteQueue.run(async () => {
    const gameKeys = fetchedGames.map((remoteGame) =>
      levelKeys.game(remoteGame.shop, remoteGame.objectId)
    );
    const localGames = await gamesSublevel.getMany(gameKeys);
    const updates = fetchedGames.flatMap((remoteGame, index) => {
      const localGame = localGames[index];
      return localGame
        ? [
            {
              type: "put" as const,
              key: gameKeys[index],
              value: mergeImportedProfileGame(
                localGame,
                remoteGame,
                collectionOrderRevision
              ),
            },
          ]
        : [];
    });
    if (updates.length) await gamesSublevel.batch(updates);
  });
};

export const mergeImportedProfileGames = async (
  shop: Game["shop"],
  objectIds: string[]
) => {
  const collectionOrderRevision = getCollectionOrderRevision();

  await chunk(
    Array.from(new Set(objectIds)),
    TARGETED_MERGE_CONCURRENCY
  ).reduce(
    (previous, objectIdChunk) =>
      previous.then(() =>
        mergeImportedProfileGameChunk(
          shop,
          objectIdChunk,
          collectionOrderRevision
        )
      ),
    Promise.resolve()
  );
};
