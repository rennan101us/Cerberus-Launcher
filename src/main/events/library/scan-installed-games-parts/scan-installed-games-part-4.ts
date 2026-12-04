import { chunk } from "lodash-es";
import { getGameAssets } from "../../catalogue/get-game-assets";
import { logger } from "@main/services";
import { getObjectIdsByFileName, unnamedPathsIn, namesTheFolder } from "./scan-installed-games-part-3";
import { UNNAMED_PATH_CANDIDATE_LIMIT, ASSET_LOOKUP_CONCURRENCY, DISCOVERED_GAMES_SHOP, DISCOVERED_GAMES_CHUNK_SIZE } from "./scan-installed-games-part-1";
import type { ScannedDirectory, ChoiceLookup, AmbiguousMatch } from "./scan-installed-games-part-1";

export const collectUnnamedPaths = (
  scannedDirectories: ScannedDirectory[],
  libraryObjectIds: Set<string>,
  claimedPaths: Set<string>
) => {
  const objectIdsByFileName = getObjectIdsByFileName();

  const results = scannedDirectories.map((scanned) =>
    unnamedPathsIn(scanned, objectIdsByFileName, libraryObjectIds, claimedPaths)
  );

  const skipped = results.flatMap((result) => result.skipped);

  if (skipped.length > 0) {
    logger.info(
      `[ScanInstalledGames] Not naming ${skipped.length} executable names claimed by more than ${UNNAMED_PATH_CANDIDATE_LIMIT} games: ${skipped.join(", ")}`
    );
  }

  return results.flatMap((result) => result.unnamed);
};

export const createLimiter = (limit: number) => {
  let active = 0;
  const waiting: (() => void)[] = [];

  const acquire = async () => {
    if (active < limit) {
      active += 1;
      return;
    }

    await new Promise<void>((resolve) => waiting.push(resolve));
  };

  const release = () => {
    const next = waiting.shift();

    if (next) {
      next();
    } else {
      active -= 1;
    }
  };

  return async <T>(task: () => Promise<T>) => {
    await acquire();

    try {
      return await task();
    } finally {
      release();
    }
  };
};

export const createChoiceResolver = () => {
  const cache = new Map<string, Promise<ChoiceLookup>>();
  const limit = createLimiter(ASSET_LOOKUP_CONCURRENCY);

  return (objectId: string) => {
    const cached = cache.get(objectId);
    if (cached !== undefined) return cached;

    const pending = limit(() =>
      getGameAssets(objectId, DISCOVERED_GAMES_SHOP).catch(() =>
        getGameAssets(objectId, DISCOVERED_GAMES_SHOP)
      )
    ).then(
      (assets): ChoiceLookup =>
        assets?.title
          ? {
              status: "found",
              choice: {
                objectId,
                title: assets.title,
                iconUrl: assets.iconUrl ?? null,
              },
            }
          : { status: "missing" },
      (err): ChoiceLookup => {
        logger.error(
          `[ScanInstalledGames] Failed to fetch assets for ${objectId}:`,
          err
        );
        return { status: "failed" };
      }
    );

    cache.set(objectId, pending);
    return pending;
  };
};

export const readLookups = (lookups: ChoiceLookup[]) => ({
  choices: lookups.flatMap((lookup) =>
    lookup.status === "found" ? [lookup.choice] : []
  ),
  failed: lookups.some((lookup) => lookup.status === "failed"),
});

export const nameByFolder = async (
  unnamed: { executablePath: string; objectIds: string[] }[],
  resolveChoice: (objectId: string) => Promise<ChoiceLookup>,
  pathByObjectId: Map<string, string>,
  ambiguousMatches: AmbiguousMatch[]
) => {
  for (const entries of chunk(unnamed, DISCOVERED_GAMES_CHUNK_SIZE)) {
    await Promise.all(
      entries.map(async ({ executablePath, objectIds }) => {
        const { choices: named, failed } = readLookups(
          await Promise.all(objectIds.map(resolveChoice))
        );

        if (failed) {
          logger.info(
            `[ScanInstalledGames] Not naming ${executablePath}, some candidate lookups failed`
          );
          return;
        }

        const choices = named.filter((choice) =>
          namesTheFolder(executablePath, choice.title)
        );

        if (choices.length === 0) return;

        if (choices.length === 1) {
          const [choice] = choices;

          if (pathByObjectId.has(choice.objectId)) return;

          logger.info(
            `[ScanInstalledGames] ${executablePath} sits in a folder named after ${choice.title}`
          );

          pathByObjectId.set(choice.objectId, executablePath);
          return;
        }

        logger.info(
          `[ScanInstalledGames] ${executablePath} sits in a folder naming ${choices.length} games`
        );

        ambiguousMatches.push({ executablePath, choices });
      })
    );
  }
};
