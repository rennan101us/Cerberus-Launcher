import { promises as fs } from "node:fs";
import type { RecompilationRef, UnlockedAchievement } from "@types";
import { getRecompilationBaseDirectory, getRecompilationInstallDirectory, resolveRecompilationPath } from "../recompilation-paths";
import recompilationMeta from "../recompilation-meta.json";
import { getRecompilationChosenTitleId } from "../recompilation-rom";
import { getTrophySourcePath, parseTrophyBitmask, parseTrophyEarnedJson, parseTrophyIdTimeLines, parseTrophyJsonLines, parseTrophyLogLines, stripTrophyLogLines, type RecompilationTrophySource } from "../recompilation-trophies";

export const TROPHY_SOURCES = recompilationMeta as Record<
  string,
  | {
      trophies?: RecompilationTrophySource;
      rom?: { titleIds?: string[] } | null;
    }
  | undefined
>;

export const getTrophySource = (slug: string) =>
  (Object.hasOwn(TROPHY_SOURCES, slug)
    ? TROPHY_SOURCES[slug]?.trophies
    : undefined) ?? null;

export const TITLE_ID_TOKEN = "{titleId}";

export const readText = (file: string) => fs.readFile(file, "utf8").catch(() => null);

export interface LogResetMark {
  ino: number;
  offset: number;
}

export const stripLogBeforeMark = async (file: string, mark: LogResetMark) => {
  const stats = await fs.stat(file).catch(() => null);
  if (!stats || stats.ino !== mark.ino || stats.size < mark.offset) return;
  const data = await fs.readFile(file);
  const head = data.subarray(0, mark.offset).toString("utf8");
  const stripped = stripTrophyLogLines(head);
  if (stripped !== head) {
    await fs.writeFile(
      file,
      Buffer.concat([Buffer.from(stripped), data.subarray(mark.offset)])
    );
  }
};

export const logTrophyIdsBeforeMark = async (
  file: string,
  mark: LogResetMark | null
) => {
  if (!mark) return [];
  const data = await fs.readFile(file).catch(() => null);
  if (!data) return [];
  return parseTrophyLogLines(
    data.subarray(0, mark.offset).toString("utf8")
  ).map(String);
};

export const createLogReader = (history: string[]) => {
  const seen = new Map<string, number>();
  let identity: number | null = null;
  let offset = 0;
  let hasReadHistory = false;
  // Bumped by a reset, so a read that started before it remembers nothing.
  let generation = 0;
  // Where the log was when the reset happened; its trophy lines up to there
  // are taken out once the port closes, or the next session would read them
  // back from the rotated log.
  let resetMark: LogResetMark | null = null;

  const remember = (contents: string) => {
    const now = Date.now();
    for (const id of parseTrophyLogLines(contents)) {
      if (!seen.has(String(id))) seen.set(String(id), now);
    }
  };

  // The port may still be writing to the log, so the Hydra does not rewrite
  // it: it reads on from where the log stood at the reset.
  const forget = async (file: string | null) => {
    generation += 1;
    seen.clear();
    hasReadHistory = true;
    const stats = file ? await fs.stat(file).catch(() => null) : null;
    if (stats) {
      identity = stats.ino;
      offset = stats.size;
      resetMark = { ino: stats.ino, offset: stats.size };
    }
  };

  const read = async (file: string): Promise<UnlockedAchievement[] | null> => {
    const startedAt = generation;
    if (!hasReadHistory) {
      hasReadHistory = true;
      for (const rotated of history) {
        const contents = await readText(rotated);
        if (contents && generation === startedAt) remember(contents);
      }
    }

    const handle = await fs.open(file, "r").catch(() => null);
    if (!handle) return null;
    try {
      const stats = await handle.stat();
      if (stats.ino !== identity || stats.size < offset) {
        identity = stats.ino;
        offset = 0;
      }

      const from = offset;
      const length = stats.size - from;
      if (length > 0) {
        const buffer = Buffer.alloc(length);
        await handle.read(buffer, 0, length, from);
        if (generation !== startedAt) return null;
        const end = buffer.lastIndexOf("\n") + 1;
        remember(buffer.subarray(0, end).toString("utf8"));
        offset = from + end;
      }
    } finally {
      await handle.close();
    }

    return Array.from(seen, ([name, unlockTime]) => ({ name, unlockTime }));
  };

  const afterSession = async (file: string) => {
    if (!resetMark) return;
    await stripLogBeforeMark(file, resetMark);
    resetMark = null;
  };

  return { read, forget, afterSession, getResetMark: () => resetMark };
};

export interface TrophyReader {
  read: (file: string) => Promise<UnlockedAchievement[] | null>;
  forget?: (file: string | null) => Promise<void>;
  /** Runs once the port closed and the last read is done. */
  afterSession?: (file: string) => Promise<void>;
  getResetMark?: () => LogResetMark | null;
}

export const createReader = (
  source: RecompilationTrophySource,
  resolvePath: (template: string) => string
): TrophyReader => {
  switch (source.kind) {
    case "bitmask":
      return {
        read: async (file) => {
          const data = await fs.readFile(file).catch(() => null);
          return data ? parseTrophyBitmask(data) : null;
        },
      };
    case "earned-json":
      return {
        read: async (file) => {
          const contents = await readText(file);
          return contents === null ? null : parseTrophyEarnedJson(contents);
        },
      };
    case "id-time-lines":
      return {
        read: async (file) => {
          const contents = await readText(file);
          return contents === null ? null : parseTrophyIdTimeLines(contents);
        },
      };
    case "jsonl":
      return {
        read: async (file) => {
          const contents = await readText(file);
          return contents === null ? null : parseTrophyJsonLines(contents);
        },
      };
    case "log":
      return createLogReader((source.history ?? []).map(resolvePath));
  }
};

export const resolveRecompilationTrophyFiles = async (
  ref: RecompilationRef,
  titleIdOverride?: string
) => {
  const source = getTrophySource(ref.slug);
  const template = source && getTrophySourcePath(source, process.platform);
  if (!source || !template) return null;

  const baseDirectory = await getRecompilationBaseDirectory(
    await getRecompilationInstallDirectory(ref.slug)
  );
  const needsTitleId = template.includes(TITLE_ID_TOKEN);
  const titleId = needsTitleId
    ? (titleIdOverride ?? (await getRecompilationChosenTitleId(ref)))
    : null;
  if (needsTitleId && !titleId) return null;
  const resolvePath = (value: string) =>
    resolveRecompilationPath(
      titleId ? value.replaceAll(TITLE_ID_TOKEN, titleId) : value,
      baseDirectory
    );
  const platform = process.platform as keyof NonNullable<
    RecompilationTrophySource["resetFiles"]
  >;

  return {
    source,
    file: resolvePath(template),
    history: (source.history ?? []).map(resolvePath),
    resetFiles: (source.resetFiles?.[platform] ?? []).map(resolvePath),
    resolvePath,
  };
};

export const resolveAllRecompilationTrophyFiles = async (
  ref: RecompilationRef
) => {
  const source = getTrophySource(ref.slug);
  const template = source && getTrophySourcePath(source, process.platform);
  const titleIds = template?.includes(TITLE_ID_TOKEN)
    ? (TROPHY_SOURCES[ref.slug]?.rom?.titleIds ?? [])
    : [];
  if (!titleIds.length) {
    const files = await resolveRecompilationTrophyFiles(ref);
    return files ? [files] : [];
  }
  const all = await Promise.all(
    titleIds.map((titleId) => resolveRecompilationTrophyFiles(ref, titleId))
  );
  return all.filter((files) => files !== null);
};

export type TrophyFiles = NonNullable<
  Awaited<ReturnType<typeof resolveRecompilationTrophyFiles>>
>;

export const rewriteText = async (
  file: string,
  change: (contents: string) => string
) => {
  const contents = await readText(file);
  if (contents === null) return;
  const changed = change(contents);
  if (changed !== contents) await fs.writeFile(file, changed);
};
