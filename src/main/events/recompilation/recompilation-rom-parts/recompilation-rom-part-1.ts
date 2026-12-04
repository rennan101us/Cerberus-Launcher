import fs from "node:fs";
import path from "node:path";
import type { Download, RecompilationRomMeta, RecompilationRomSource } from "@types";
import { isCompletedLikeDownload } from "../../../../types";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { parseParamSfoValue } from "@main/services/emulators/param-sfo";
import { resolveRecompilationPath } from "../recompilation-paths";
import recompilationMeta from "../recompilation-meta.json";

export type MetaPlatform = "win32" | "linux";

export const ROM_META = recompilationMeta as Record<
  string,
  | {
      rom: RecompilationRomMeta | null;
      hideConsole?: boolean;
      executable?: Partial<Record<MetaPlatform, string>>;
    }
  | undefined
>;

export const getRecompilationRomMeta = (slug: string): RecompilationRomMeta | null =>
  (Object.hasOwn(ROM_META, slug) ? ROM_META[slug]?.rom : null) ?? null;

export const shouldHideRecompilationConsole = (slug: string) =>
  Object.hasOwn(ROM_META, slug) && ROM_META[slug]?.hideConsole === true;

export const getRecompilationExecutableOverride = (slug: string) =>
  (Object.hasOwn(ROM_META, slug)
    ? ROM_META[slug]?.executable?.[process.platform as MetaPlatform]
    : undefined) ?? null;

export type RomKind = Pick<RecompilationRomMeta, "extensions" | "folder" | "titleIds">;

export const EMPTY_ROM_KIND: RomKind = { extensions: [] };

export const ROM_CHOICE_FILE = ".hydra-recompilation-rom.json";

export const EXTRACTED_ROM_FOLDER = ".hydra-rom";

export const ARCHIVE_EXTENSIONS = new Set([".zip", ".7z", ".rar"]);

export const ROM_SCAN_DEPTH = 2;

export interface RomChoice {
  source: RecompilationRomSource;
  path?: string;
  preparedFrom?: string;
  preparedTarget?: string;
  launched?: boolean;
  checkedFrom?: string;
  /** Port version the ROM was last prepared for, kept for ports with `prepareOnUpdate`. */
  preparedVersion?: string;
}

export const hasExtension = (filePath: string, extensions: string[]) =>
  extensions.includes(path.extname(filePath).toLowerCase());

export const fileExists = async (filePath: string | null | undefined) => {
  if (!filePath) return false;
  try {
    return (await fs.promises.stat(filePath)).isFile();
  } catch {
    return false;
  }
};

export const isFolderRom = (kind: RomKind) => Boolean(kind.folder?.length);

export const PS4_PARAM_SFO = path.join("sce_sys", "param.sfo");

export const toParamSfoKey = (value: string) =>
  value.replace(/[^A-Z0-9]/gi, "").toUpperCase();

export const readParamSfoKey = async (directory: string, key: string) => {
  const data = await fs.promises
    .readFile(path.join(directory, PS4_PARAM_SFO))
    .catch(() => null);
  const value = data ? parseParamSfoValue(data, key) : null;
  return value ? toParamSfoKey(value) : null;
};

export const readTitleId = (directory: string) =>
  readParamSfoKey(directory, "TITLE_ID");

export const isSupportedGameVersion = async (
  directory: string,
  meta: RecompilationRomMeta
) => {
  if (!meta.appVersions?.length) return true;
  const version = await readParamSfoKey(directory, "APP_VER");
  return (
    version !== null && meta.appVersions.map(toParamSfoKey).includes(version)
  );
};

export const hasGameFiles = async (
  directory: string | null | undefined,
  kind: RomKind
) => {
  if (!directory) return false;
  try {
    if (!(await fs.promises.stat(directory)).isDirectory()) return false;
  } catch {
    return false;
  }
  for (const file of kind.folder ?? []) {
    if (!(await fileExists(path.join(directory, ...file.split("/"))))) {
      return false;
    }
  }
  return true;
};

export const isPortGame = async (directory: string, kind: RomKind) => {
  if (!kind.titleIds?.length) return true;
  const titleId = await readTitleId(directory);
  return titleId !== null && kind.titleIds.includes(titleId);
};

export const isGameFolder = async (
  directory: string | null | undefined,
  kind: RomKind
) =>
  (await hasGameFiles(directory, kind)) && (await isPortGame(directory!, kind));

export const toGameFolder = (romPath: string) =>
  path.basename(romPath).toLowerCase() === "eboot.bin"
    ? path.dirname(romPath)
    : romPath;

export const romExists = (romPath: string | null | undefined, kind: RomKind) =>
  isFolderRom(kind) ? isGameFolder(romPath, kind) : fileExists(romPath);

export const findGameFolder = async (
  directory: string,
  kind: RomKind,
  depth = 0
): Promise<string | null> => {
  if (await isGameFolder(directory, kind)) return directory;
  if (depth >= ROM_SCAN_DEPTH) return null;

  const entries = await fs.promises
    .readdir(directory, { withFileTypes: true })
    .catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = await findGameFolder(
      path.join(directory, entry.name),
      kind,
      depth + 1
    );
    if (found) return found;
  }
  return null;
};

export const readRomChoice = async (
  installDirectory: string
): Promise<RomChoice | null> => {
  try {
    const raw = await fs.promises.readFile(
      path.join(installDirectory, ROM_CHOICE_FILE),
      "utf-8"
    );
    const parsed = JSON.parse(raw) as RomChoice;
    return parsed.source === "library" || parsed.source === "file"
      ? parsed
      : null;
  } catch {
    return null;
  }
};

export const writeRomChoice = async (installDirectory: string, choice: RomChoice) => {
  await fs.promises.mkdir(installDirectory, { recursive: true });
  await fs.promises.writeFile(
    path.join(installDirectory, ROM_CHOICE_FILE),
    JSON.stringify(choice, null, 2)
  );
};

export const findRomInFolder = async (
  directory: string,
  extensions: string[],
  depth = 0
): Promise<{ path: string; size: number } | null> => {
  if (depth > ROM_SCAN_DEPTH) return null;

  let best: { path: string; size: number } | null = null;
  const entries = await fs.promises
    .readdir(directory, { withFileTypes: true })
    .catch(() => []);

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    let candidate: { path: string; size: number } | null = null;
    if (entry.isDirectory()) {
      candidate = await findRomInFolder(entryPath, extensions, depth + 1);
    } else if (entry.isFile() && hasExtension(entry.name, extensions)) {
      candidate = {
        path: entryPath,
        size: (await fs.promises.stat(entryPath)).size,
      };
    }
    if (candidate && (!best || candidate.size > best.size)) best = candidate;
  }

  return best;
};

export const getDownloadedRomPath = async (download: Download, kind: RomKind) => {
  if (!download.folderName) return null;
  const downloaded = path.join(download.downloadPath, download.folderName);
  if (isFolderRom(kind)) return findGameFolder(downloaded, kind);
  const { extensions } = kind;
  if (await fileExists(downloaded)) {
    return hasExtension(downloaded, extensions) ||
      ARCHIVE_EXTENSIONS.has(path.extname(downloaded).toLowerCase())
      ? downloaded
      : null;
  }
  return (await findRomInFolder(downloaded, extensions))?.path ?? null;
};

export const getLibraryRomPath = async (objectId: string, kind: RomKind) => {
  const key = levelKeys.game("launchbox", objectId);

  const download = await downloadsSublevel.get(key).catch(() => null);
  if (download && isCompletedLikeDownload(download)) {
    if (download.extracting) return null;
    const downloaded = await getDownloadedRomPath(download, kind);
    if (downloaded) return downloaded;
  } else if (
    download &&
    download.status !== "error" &&
    download.status !== "removed"
  ) {
    return null;
  }

  const game = await gamesSublevel.get(key).catch(() => null);
  if (!game || game.isDeleted) return null;
  const candidates = [
    game.selectedDiscPath,
    ...(game.discs ?? []).map((disc) => disc.path),
  ];
  for (const disc of candidates) {
    if (!disc) continue;
    const matches = isFolderRom(kind) || hasExtension(disc, kind.extensions);
    if (matches && (await romExists(disc, kind))) return disc;
  }
  return null;
};

export const getCopyTarget = (
  meta: RecompilationRomMeta,
  baseDirectory: string,
  romName: string
) => {
  const template = meta.copyTo?.[process.platform as MetaPlatform];
  return template
    ? resolveRecompilationPath(template, baseDirectory, romName)
    : null;
};
