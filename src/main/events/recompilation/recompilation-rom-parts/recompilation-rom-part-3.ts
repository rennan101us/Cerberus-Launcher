import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { RecompilationActionResult, RecompilationRomMeta, RecompilationRomSource } from "@types";
import { logger, SevenZip } from "@main/services";
import { isPs4PkgPath, readPs4PkgInfo } from "@main/services/ps4-pkg";
import { getRecompilationInstallDirectory, parseRecompilationRef, readInstallMarker } from "../recompilation-paths";
import { toZ64 } from "../n64-rom";
import { getRecompilationRomMeta, isFolderRom, readRomChoice, getLibraryRomPath, ARCHIVE_EXTENSIONS, writeRomChoice, isSupportedGameVersion, EXTRACTED_ROM_FOLDER, findRomInFolder, getCopyTarget } from "./recompilation-rom-part-1";
import { checkChosenPkg, toChosenPath, checkChosenRom } from "./recompilation-rom-part-2";
import { getRequiredVersionLabel } from "./recompilation-rom-part-4";

export const checkRecompilationRom = async (
  rawRef: unknown,
  rawPath: unknown
): Promise<RecompilationActionResult> => {
  const ref = parseRecompilationRef(rawRef);
  const meta = ref ? getRecompilationRomMeta(ref.slug) : null;
  if (!ref || !meta) return { ok: false, reason: "invalid_port" };
  if (
    typeof rawPath === "string" &&
    isFolderRom(meta) &&
    isPs4PkgPath(rawPath)
  ) {
    const problem = await checkChosenPkg(ref, rawPath, meta);
    if (problem) return problem;
    const info = await readPs4PkgInfo(rawPath).catch(() => null);
    return { ok: true, isUpdate: info?.kind === "patch" };
  }
  const chosenPath = toChosenPath(rawPath, meta);
  const problem = await checkChosenRom("file", chosenPath, meta);
  if (problem) return problem;
  return isFolderRom(meta) && typeof chosenPath === "string"
    ? { ok: true, path: chosenPath }
    : { ok: true };
};

export const setRecompilationRom = async (
  rawRef: unknown,
  rawChoice: unknown
): Promise<RecompilationActionResult> => {
  const ref = parseRecompilationRef(rawRef);
  const meta = ref ? getRecompilationRomMeta(ref.slug) : null;
  if (!ref || !meta) {
    return { ok: false, reason: "invalid_port" };
  }

  const { source, path: rawRomPath } = (rawChoice ?? {}) as Record<
    string,
    unknown
  >;
  const romPath = toChosenPath(rawRomPath, meta);
  const problem = await checkChosenRom(source, romPath, meta);
  if (problem) return problem;

  const installDirectory = await getRecompilationInstallDirectory(ref.slug);
  const previous = await readRomChoice(installDirectory);
  const chosenPath =
    source === "file"
      ? (romPath as string)
      : await getLibraryRomPath(ref.objectId, meta);
  const isChecked =
    chosenPath !== null &&
    (isFolderRom(meta) ||
      !ARCHIVE_EXTENSIONS.has(path.extname(chosenPath).toLowerCase()));
  await writeRomChoice(installDirectory, {
    preparedFrom: previous?.preparedFrom,
    preparedTarget: previous?.preparedTarget,
    preparedVersion: previous?.preparedVersion,
    launched: false,
    // checkChosenRom only lets "file" and "library" through.
    source: source as RecompilationRomSource,
    path: source === "file" ? (romPath as string) : undefined,
    checkedFrom: isChecked ? chosenPath : undefined,
  });

  const supported = isChecked
    ? await isSupportedRomVersion(chosenPath, meta)
    : true;
  if (supported) return { ok: true };
  return meta.requireAppVersion
    ? {
        ok: true,
        warning: "rom_update_required",
        requiredVersion: getRequiredVersionLabel(meta),
      }
    : { ok: true, warning: "rom_version" };
};

export const MAX_HASHED_ROM_BYTES = 128 * 1024 * 1024;

export const isSupportedRomVersion = async (
  romPath: string,
  meta: RecompilationRomMeta
) => {
  if (isFolderRom(meta)) return isSupportedGameVersion(romPath, meta);
  if (!meta.sha1?.length) return true;
  if (ARCHIVE_EXTENSIONS.has(path.extname(romPath).toLowerCase())) return true;

  try {
    const { size } = await fs.promises.stat(romPath);
    if (size > MAX_HASHED_ROM_BYTES) return true;

    const data = await fs.promises.readFile(romPath);
    // Identifies the ROM dump against the hashes the ports publish; not a security check.
    const sha1 = (bytes: Buffer) =>
      crypto.createHash("sha1").update(bytes).digest("hex"); // NOSONAR
    if (meta.sha1.includes(sha1(data))) return true;

    const isN64 = meta.extensions.includes(".z64");
    return isN64 && meta.sha1.includes(sha1(toZ64(data)));
  } catch (error) {
    logger.warn("Failed to check the ROM version", error);
    return true;
  }
};

export const unpackRom = async (
  romPath: string,
  installDirectory: string,
  extensions: string[]
) => {
  if (!ARCHIVE_EXTENSIONS.has(path.extname(romPath).toLowerCase())) {
    return romPath;
  }

  const outputPath = path.join(installDirectory, EXTRACTED_ROM_FOLDER);
  await fs.promises.rm(outputPath, { recursive: true, force: true });
  await SevenZip.extractFile({ filePath: romPath, outputPath });

  const extracted = await findRomInFolder(outputPath, extensions);
  if (!extracted) throw new Error("rom_not_found");
  return extracted.path;
};

export const writeRomFile = async (
  source: string,
  destination: string,
  format: RecompilationRomMeta["format"]
) => {
  if (format === "z64") {
    const data = await fs.promises.readFile(source);
    const converted = toZ64(data);
    if (converted !== data) {
      await fs.promises.writeFile(destination, converted);
      return;
    }
  }

  try {
    await fs.promises.link(source, destination);
  } catch {
    await fs.promises.copyFile(source, destination);
  }
};

export const removeStaleRomTarget = async (
  installDirectory: string,
  previous: string | undefined,
  current: string | null,
  romPath: string
) => {
  if (!previous || previous === current) return;
  if (path.resolve(previous) === path.resolve(romPath)) return;

  const relative = path.relative(installDirectory, previous);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return;
  await fs.promises.rm(previous, { force: true });
};

export const copyRom = async (
  source: string,
  target: string,
  format: RecompilationRomMeta["format"]
) => {
  if (path.resolve(source) === path.resolve(target)) return;

  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  const temporaryTarget = `${target}.hydra-partial`;
  await fs.promises.rm(temporaryTarget, { force: true });

  try {
    await writeRomFile(source, temporaryTarget, format);
    await fs.promises.rm(target, { force: true });
    await fs.promises.rename(temporaryTarget, target);
  } finally {
    await fs.promises.rm(temporaryTarget, { force: true });
  }
};

export const fillRomPlaceholders = (value: string, romPath: string) =>
  value
    .replaceAll("{rom}", () => romPath)
    .replaceAll("{romName}", () => path.basename(romPath));

export const getRomTarget = (
  meta: RecompilationRomMeta,
  installDirectory: string,
  baseDirectory: string,
  romPath: string
) => {
  const copyTarget = getCopyTarget(meta, baseDirectory, path.basename(romPath));
  if (copyTarget) return copyTarget;
  if (meta.format !== "z64" || path.extname(romPath).toLowerCase() === ".z64") {
    return null;
  }
  return path.join(
    installDirectory,
    EXTRACTED_ROM_FOLDER,
    `${path.parse(romPath).name}.z64`
  );
};

export const PORT_EXECUTABLE = "{exe}";

export const findInstallerExecutable = async (
  name: string,
  installDirectory: string
) => {
  if (name === PORT_EXECUTABLE) {
    return (await readInstallMarker(installDirectory))?.executablePath ?? null;
  }
  const candidates =
    process.platform === "win32" ? [`${name}.exe`, name] : [name];
  return (
    candidates
      .map((candidate) => path.join(installDirectory, candidate))
      .find((candidate) => fs.existsSync(candidate)) ?? null
  );
};
