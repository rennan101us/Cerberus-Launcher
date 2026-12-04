import fs from "node:fs";
import path from "node:path";
import type { RecompilationActionResult, RecompilationRef, RecompilationRomMeta, RecompilationRomState } from "@types";
import { assertPs4UpdateFits, installPs4Pkg, isPs4PkgPath, Ps4PkgError, readPs4PkgInfo } from "@main/services/ps4-pkg";
import { getRecompilationBaseDirectory, getRecompilationInstallDirectory, parseRecompilationRef, readInstallMarker, resolveRecompilationPath } from "../recompilation-paths";
import { formatPs4Version, isPs4PkgJobRunning, runPs4PkgJob } from "../../emulators/ps4-pkg-job";
import { isPreparedForVersion } from "../recompilation-prepare";
import { fileExists, getCopyTarget, getRecompilationRomMeta, EMPTY_ROM_KIND, readRomChoice, getLibraryRomPath, romExists, isFolderRom, hasGameFiles, isPortGame, hasExtension, toGameFolder, isGameFolder } from "./recompilation-rom-part-1";
import { setRecompilationRom } from "./recompilation-rom-part-3";
import type { RomChoice, MetaPlatform } from "./recompilation-rom-part-1";

export const isPortReady = async (
  meta: RecompilationRomMeta,
  baseDirectory: string,
  choice: RomChoice | null
) => {
  const imported = meta.imported?.[process.platform as MetaPlatform] ?? [];
  for (const template of imported) {
    if (
      await fileExists(resolveRecompilationPath(template, baseDirectory, ""))
    ) {
      return true;
    }
  }
  return (
    getCopyTarget(meta, baseDirectory, "") !== null &&
    (await fileExists(choice?.preparedTarget))
  );
};

export const isPreparedForInstalledVersion = async (
  meta: RecompilationRomMeta,
  installDirectory: string,
  choice: RomChoice | null,
  romPath: string | null
) =>
  meta.prepareOnUpdate === true &&
  isPreparedForVersion(
    meta,
    choice,
    romPath,
    (await readInstallMarker(installDirectory))?.version
  );

export const getRecompilationRomState = async (
  rawRef: unknown
): Promise<RecompilationRomState | null> => {
  const ref = parseRecompilationRef(rawRef);
  if (!ref) return null;

  const meta = getRecompilationRomMeta(ref.slug);
  const kind = meta ?? EMPTY_ROM_KIND;
  const installDirectory = await getRecompilationInstallDirectory(ref.slug);
  const [choice, libraryRomPath] = await Promise.all([
    readRomChoice(installDirectory),
    getLibraryRomPath(ref.objectId, kind),
  ]);

  let romPath: string | null = null;
  if (choice?.source === "file" && (await romExists(choice.path, kind))) {
    romPath = choice.path!;
  } else if (choice?.source === "library") {
    romPath = libraryRomPath;
  }

  return {
    handlesRom: meta !== null,
    source: choice?.source ?? null,
    romPath,
    libraryRomPath,
    needsPreparation: Boolean(meta?.path?.installer),
    isFolder: isFolderRom(kind),
    isReady: meta
      ? (await isPortReady(
          meta,
          await getRecompilationBaseDirectory(installDirectory),
          choice
        )) ||
        (await isPreparedForInstalledVersion(
          meta,
          installDirectory,
          choice,
          romPath
        ))
      : false,
    extensions: (meta?.extensions ?? []).map((extension) => extension.slice(1)),
  };
};

export const checkChosenRom = async (
  source: unknown,
  romPath: unknown,
  meta: RecompilationRomMeta
): Promise<RecompilationActionResult | null> => {
  if (source === "library") return null;
  if (source !== "file") return { ok: false, reason: "invalid_rom" };
  if (typeof romPath !== "string" || !fs.existsSync(romPath)) {
    return { ok: false, reason: "rom_not_found" };
  }

  if (isFolderRom(meta)) {
    if (!(await hasGameFiles(romPath, meta))) {
      // An update or patch folder has the eboot.bin but not the whole game.
      const hasEboot = await fileExists(path.join(romPath, "eboot.bin"));
      return {
        ok: false,
        reason: hasEboot ? "rom_not_full_game" : "rom_wrong_format",
      };
    }
    return (await isPortGame(romPath, meta))
      ? null
      : { ok: false, reason: "rom_other_game" };
  }

  const isValid =
    (await fileExists(romPath)) && hasExtension(romPath, meta.extensions);
  return isValid ? null : { ok: false, reason: "rom_wrong_format" };
};

export const toChosenPath = (rawPath: unknown, meta: RecompilationRomMeta) =>
  typeof rawPath === "string" && isFolderRom(meta)
    ? toGameFolder(rawPath)
    : rawPath;

export const getChosenGameFolder = async (
  ref: RecompilationRef,
  meta: RecompilationRomMeta
) => {
  const choice = await readRomChoice(
    await getRecompilationInstallDirectory(ref.slug)
  );
  const folder =
    choice?.source === "library"
      ? await getLibraryRomPath(ref.objectId, meta)
      : choice?.source === "file"
        ? choice.path
        : null;
  return folder && (await isGameFolder(folder, meta)) ? folder : null;
};

export const checkChosenPkg = async (
  ref: RecompilationRef,
  pkgPath: string,
  meta: RecompilationRomMeta
): Promise<RecompilationActionResult | null> => {
  if (!fs.existsSync(pkgPath)) return { ok: false, reason: "rom_not_found" };

  const info = await readPs4PkgInfo(pkgPath).catch(() => null);
  if (
    !info ||
    info.isDeltaPatch ||
    (info.kind !== "game" && info.kind !== "patch")
  ) {
    return { ok: false, reason: "rom_wrong_format" };
  }
  if (meta.titleIds?.length && !meta.titleIds.includes(info.titleId)) {
    return { ok: false, reason: "rom_other_game" };
  }
  if (info.kind === "patch") {
    const gameFolder = await getChosenGameFolder(ref, meta);
    if (!gameFolder) return { ok: false, reason: "rom_update_needs_game" };
    try {
      await assertPs4UpdateFits(info, gameFolder);
    } catch (error) {
      return { ok: false, reason: toPkgFailureReason(error) };
    }
  }
  return null;
};

export const PKG_FAILURE_REASONS: Record<string, string> = {
  no_space: "rom_pkg_no_space",
  cancelled: "rom_pkg_cancelled",
  missing_base_game: "rom_update_needs_game",
  other_game: "rom_other_game",
  not_newer: "rom_pkg_not_newer",
  keys_unavailable: "rom_pkg_keys_unavailable",
};

export function toPkgFailureReason(error: unknown) {
  const code = error instanceof Ps4PkgError ? error.code : "failed";
  return PKG_FAILURE_REASONS[code] ?? "rom_pkg_failed";
}

export const extractRecompilationRomPkg = async (
  rawRef: unknown,
  rawPath: unknown
): Promise<RecompilationActionResult> => {
  const ref = parseRecompilationRef(rawRef);
  const meta = ref ? getRecompilationRomMeta(ref.slug) : null;
  if (!ref || !meta || !isFolderRom(meta)) {
    return { ok: false, reason: "invalid_port" };
  }
  if (typeof rawPath !== "string" || !isPs4PkgPath(rawPath)) {
    return { ok: false, reason: "rom_wrong_format" };
  }
  if (isPs4PkgJobRunning()) return { ok: false, reason: "rom_pkg_busy" };

  const problem = await checkChosenPkg(ref, rawPath, meta);
  if (problem) return problem;

  const info = await readPs4PkgInfo(rawPath);
  const { isPs4GameRunning } = await import("../../emulators/ps4-pkg-actions");
  if (
    info.kind === "patch" &&
    (await isPs4GameRunning("launchbox", ref.objectId))
  ) {
    return { ok: false, reason: "rom_game_running" };
  }
  const gameDirectory = await getChosenGameFolder(ref, meta);
  // Checked again right before starting: another job may have begun while
  // the PKG was being read.
  if (isPs4PkgJobRunning()) return { ok: false, reason: "rom_pkg_busy" };
  void runPs4PkgJob(
    "launchbox",
    ref.objectId,
    info.kind === "patch" ? "update" : "extract",
    {},
    async (signal, onProgress) => {
      const installed = await installPs4Pkg({
        pkgPath: rawPath,
        gameDirectory,
        onProgress,
        signal,
      });
      await setRecompilationRom(ref, {
        source: "file",
        path: installed.gameDirectory,
      });
      return { version: formatPs4Version(info.appVersion) };
    }
  );
  return { ok: true };
};
