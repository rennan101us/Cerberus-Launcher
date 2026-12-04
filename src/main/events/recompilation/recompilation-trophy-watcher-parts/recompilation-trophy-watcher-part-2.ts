import { promises as fs } from "node:fs";
import path from "node:path";
import type { RecompilationRef } from "@types";
import { AchievementMemoryStore } from "@main/services/achievements/achievement-memory-store";
import { achievementsLogger } from "@main/services/logger";
import { startTrophyFileWatcher, type TrophyFileWatcher } from "@main/services/emulators/trophy-file-watcher";
import { getRecompilationInstallDirectory } from "../recompilation-paths";
import { getTrophySourcePath, keepCatalogueTrophies, removeTrophiesFromBitmask, removeTrophiesFromEarnedJson, removeTrophiesFromIdLines, removeTrophiesFromIdTimeLines, removeTrophiesFromJsonLines, withHydraPlatinum } from "../recompilation-trophies";
import { rewriteText, readText, resolveRecompilationTrophyFiles, stripLogBeforeMark, getTrophySource, createReader, logTrophyIdsBeforeMark } from "./recompilation-trophy-watcher-part-1";
import type { TrophyFiles, LogResetMark, TrophyReader } from "./recompilation-trophy-watcher-part-1";

export const removeResetTrophies = async (files: TrophyFiles, ids: string[]) => {
  switch (files.source.kind) {
    case "bitmask": {
      const data = await fs.readFile(files.file).catch(() => null);
      if (data) {
        await fs.writeFile(files.file, removeTrophiesFromBitmask(data, ids));
      }
      break;
    }
    case "id-time-lines":
      await rewriteText(files.file, (contents) =>
        removeTrophiesFromIdTimeLines(contents, ids)
      );
      break;
    case "jsonl":
      await rewriteText(files.file, (contents) =>
        removeTrophiesFromJsonLines(contents, ids)
      );
      break;
    case "earned-json":
      for (const file of [files.file, `${files.file}.bak`]) {
        await rewriteText(file, (contents) =>
          removeTrophiesFromEarnedJson(contents, ids)
        );
      }
      break;
    case "log":
      break;
  }
  for (const file of files.resetFiles) {
    await rewriteText(file, (contents) =>
      removeTrophiesFromIdLines(contents, ids)
    );
  }
};

export interface RecompilationTrophyWatcher
  extends Omit<TrophyFileWatcher, "finish"> {
  /**
   * The last read. With the port still open (the Hydra quits first), the
   * clean-up after a reset is saved and runs before the next launch instead.
   */
  finish: (portClosed?: boolean) => Promise<void>;
}

export const PENDING_RESET_FILE = ".hydra-trophy-reset.json";

export interface PendingTrophyReset {
  ids: string[];
  log: LogResetMark | null;
  file?: string;
}

export const pendingResetPath = async (slug: string) =>
  path.join(await getRecompilationInstallDirectory(slug), PENDING_RESET_FILE);

export const savePendingTrophyReset = async (
  slug: string,
  pending: PendingTrophyReset
) => {
  const file = await pendingResetPath(slug);
  const saved = await readText(file);
  const previous: PendingTrophyReset | null = saved
    ? (JSON.parse(saved) as PendingTrophyReset)
    : null;
  await fs.writeFile(
    file,
    JSON.stringify({
      ids: [...new Set([...(previous?.ids ?? []), ...pending.ids])],
      log: pending.log ?? previous?.log ?? null,
      file: pending.file ?? previous?.file,
    })
  );
};

export const clearPendingTrophyReset = async (slug: string) => {
  await fs.rm(await pendingResetPath(slug), { force: true });
};

export const readPendingTrophyReset = async (
  slug: string
): Promise<PendingTrophyReset | null> => {
  const contents = await readText(await pendingResetPath(slug));
  if (contents === null) return null;
  try {
    const pending = JSON.parse(contents) as PendingTrophyReset;
    return {
      ids: pending.ids ?? [],
      log: pending.log ?? null,
      file: pending.file,
    };
  } catch {
    await clearPendingTrophyReset(slug);
    return null;
  }
};

export const applyPendingTrophyReset = async (ref: RecompilationRef) => {
  const pending = await readPendingTrophyReset(ref.slug);
  if (!pending) return;
  const resolved = await resolveRecompilationTrophyFiles(ref);
  const files =
    resolved && pending.file ? { ...resolved, file: pending.file } : resolved;
  if (files) {
    await removeResetTrophies(files, pending.ids);
    if (pending.log) await stripLogBeforeMark(files.file, pending.log);
  }
  await clearPendingTrophyReset(ref.slug);
};

export const startRecompilationTrophyWatcher = (
  ref: RecompilationRef,
  gameKey: string
): RecompilationTrophyWatcher | null => {
  const source = getTrophySource(ref.slug);
  if (!source || !getTrophySourcePath(source, process.platform)) return null;

  let files: Awaited<ReturnType<typeof resolveRecompilationTrophyFiles>> = null;
  let reader: TrophyReader | null = null;

  const watcher = startTrophyFileWatcher({
    gameKey,
    label: ref.slug,
    skipSouvenirCapture: true,
    resolveFile: async () => {
      files ??= await resolveRecompilationTrophyFiles(ref);
      return files?.file ?? null;
    },
    readUnlocks: (file) => {
      if (!files) return Promise.resolve(null);
      reader ??= createReader(source, files.resolvePath);
      return reader.read(file);
    },
    onForget: async (file) => {
      if (files) reader ??= createReader(source, files.resolvePath);
      await reader?.forget?.(file);
    },
    completeUnlocks: (unlocks, catalogue, game) => {
      const names = catalogue.map((achievement) => achievement.name);
      const known = keepCatalogueTrophies(unlocks, names);
      if (!source.grantPlatinum) return known;

      const alreadyUnlocked =
        AchievementMemoryStore.get(game.shop, game.objectId)
          ?.unlockedAchievements ?? [];
      return withHydraPlatinum(known, names, alreadyUnlocked);
    },
  });

  const resetIds = new Set<string>();
  // A clean-up that could not run before this launch: its trophies are not
  // imported, and the clean-up is tried again when the port closes.
  void readPendingTrophyReset(ref.slug).then((pending) => {
    if (!pending) return;
    for (const id of pending.ids) resetIds.add(id);
    watcher.ignore(pending.ids);
  });

  return {
    ignore: watcher.ignore,
    forget: async () => {
      const ids = await watcher.forget();
      for (const id of ids) resetIds.add(id);
      return ids;
    },
    finish: async (portClosed = true) => {
      await watcher.finish();
      const resolved = files;
      if (!resolved) return;
      const logMark = reader?.getResetMark?.() ?? null;
      if (resetIds.size === 0 && !logMark) return;

      const work = portClosed
        ? removeResetTrophies(resolved, [...resetIds])
            .then(() =>
              logMark ? stripLogBeforeMark(resolved.file, logMark) : undefined
            )
            .then(() => clearPendingTrophyReset(ref.slug))
        : logTrophyIdsBeforeMark(resolved.file, logMark).then((logIds) =>
            savePendingTrophyReset(ref.slug, {
              ids: [...new Set([...resetIds, ...logIds])],
              log: logMark,
              file: resolved.file,
            })
          );
      await work.catch((error) =>
        achievementsLogger.error(
          `Failed to clean the ${ref.slug} trophies after a reset`,
          error
        )
      );
    },
  };
};
