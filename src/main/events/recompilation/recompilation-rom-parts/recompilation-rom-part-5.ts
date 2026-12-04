import path from "node:path";
import type { RecompilationPrepareStep, RecompilationRef } from "@types";
import { logger } from "@main/services";
import { getRecompilationBaseDirectory, getRecompilationInstallDirectory, readInstallMarker, resolveRecompilationPath } from "../recompilation-paths";
import { getOnlineLaunchEnv } from "../recompilation-port-settings";
import { getRecompilationRomMeta, readRomChoice, isFolderRom, isSupportedGameVersion, fileExists, ARCHIVE_EXTENSIONS, findRomInFolder, EXTRACTED_ROM_FOLDER, writeRomChoice, toGameFolder, ROM_META, readTitleId } from "./recompilation-rom-part-1";
import { getRecompilationRomState } from "./recompilation-rom-part-2";
import { refuseOutdatedGame, runRomInstaller, writeRomConfig, writePortSettings, getHydraAccount, warnUnsupportedRom } from "./recompilation-rom-part-4";
import { unpackRom, getRomTarget, copyRom, removeStaleRomTarget, isSupportedRomVersion, fillRomPlaceholders } from "./recompilation-rom-part-3";
import type { RecompilationLaunch } from "./recompilation-rom-part-4";

export const prepareRecompilationRom = async (
  ref: RecompilationRef,
  installDirectory: string,
  onStep?: (step: RecompilationPrepareStep) => void
): Promise<RecompilationLaunch> => {
  const meta = getRecompilationRomMeta(ref.slug);
  if (!meta) return { ok: true, args: [], env: {} };

  const state = await getRecompilationRomState(ref);
  const choice = await readRomChoice(installDirectory);

  const isNewRom =
    Boolean(state?.romPath) && choice?.preparedFrom !== state?.romPath;
  // Ports prepared per version are ready yet still need their launch arguments.
  if (state?.isReady && !isNewRom && !meta.prepareOnUpdate) {
    return { ok: true, args: [], env: {} };
  }

  if (!state?.romPath || !choice) return { ok: false, reason: "no_rom" };

  const portVersion = meta.prepareOnUpdate
    ? ((await readInstallMarker(installDirectory))?.version ?? undefined)
    : choice.preparedVersion;
  const isPrepared =
    choice.preparedFrom === state.romPath &&
    choice.preparedVersion === portVersion;
  let romPath = state.romPath;

  if (
    meta.requireAppVersion &&
    isFolderRom(meta) &&
    !(await isSupportedGameVersion(state.romPath, meta))
  ) {
    await refuseOutdatedGame(installDirectory, meta);
    return { ok: false, reason: "rom_update_required" };
  }

  let onlineEnv: Record<string, string> = {};

  try {
    if (isFolderRom(meta)) {
      // A game folder is used where it is: nothing to unpack or copy.
    } else if (!isPrepared || !(await fileExists(romPath))) {
      romPath = await unpackRom(
        state.romPath,
        installDirectory,
        meta.extensions
      );
    } else if (
      ARCHIVE_EXTENSIONS.has(path.extname(state.romPath).toLowerCase())
    ) {
      romPath =
        (
          await findRomInFolder(
            path.join(installDirectory, EXTRACTED_ROM_FOLDER),
            meta.extensions
          )
        )?.path ??
        (await unpackRom(state.romPath, installDirectory, meta.extensions));
    }

    const baseDirectory = await getRecompilationBaseDirectory(installDirectory);
    const target = getRomTarget(meta, installDirectory, baseDirectory, romPath);
    if (target && (!isPrepared || !(await fileExists(target)))) {
      await copyRom(romPath, target, meta.format);
    }
    const sourceRomPath = romPath;
    if (target) romPath = target;
    await removeStaleRomTarget(
      installDirectory,
      choice.preparedTarget,
      target,
      sourceRomPath
    );

    if (meta.path?.installer && (!isPrepared || meta.imported)) {
      await runRomInstaller(
        meta.path.installer,
        installDirectory,
        romPath,
        onStep
      );
    }
    if (meta.path?.config) {
      await writeRomConfig(meta.path.config, baseDirectory, romPath);
    }
    await writePortSettings(meta, baseDirectory);
    if (meta.path?.online) {
      onlineEnv = await getOnlineLaunchEnv(
        meta.path.online,
        (template) => resolveRecompilationPath(template, baseDirectory, ""),
        await getHydraAccount()
      );
    }

    // ROMs downloaded or picked inside an archive are only checked once they are unpacked.
    const needsVersionCheck = choice.checkedFrom !== state.romPath;
    if (
      needsVersionCheck &&
      !(await isSupportedRomVersion(sourceRomPath, meta))
    ) {
      await warnUnsupportedRom(installDirectory);
    }

    if (
      !isPrepared ||
      needsVersionCheck ||
      (target ?? undefined) !== choice.preparedTarget
    ) {
      await writeRomChoice(installDirectory, {
        ...choice,
        checkedFrom: state.romPath,
        preparedFrom: state.romPath,
        preparedTarget: target ?? undefined,
        preparedVersion: portVersion,
        launched: isPrepared ? choice.launched : false,
      });
    }
  } catch (error) {
    logger.error(`Failed to prepare the ROM for ${ref.slug}`, error);
    return { ok: false, reason: "rom_prepare_failed" };
  }

  const passRom =
    meta.imported !== undefined ||
    !(meta.once && isPrepared && choice.launched);
  const fill = (value: string) => fillRomPlaceholders(value, romPath);

  return {
    ok: true,
    args: passRom ? (meta.path?.arg ?? []).map(fill) : [],
    env: {
      ...(passRom
        ? Object.fromEntries(
            Object.entries(meta.path?.env ?? {}).map(([key, value]) => [
              key,
              fill(value),
            ])
          )
        : {}),
      ...onlineEnv,
    },
  };
};

export const markRecompilationRomLaunched = async (
  installDirectory: string
) => {
  const choice = await readRomChoice(installDirectory);
  if (choice && !choice.launched) {
    await writeRomChoice(installDirectory, { ...choice, launched: true });
  }
};

export const getRecompilationGameFolder = async (
  objectId: string,
  slug: string
) => {
  const meta = getRecompilationRomMeta(slug);
  if (!meta || !isFolderRom(meta)) return null;
  const state = await getRecompilationRomState({ objectId, slug });
  return state?.romPath ? toGameFolder(state.romPath) : null;
};

export const listRecompilationGameFolders = async (objectId: string) => {
  const folders: string[] = [];
  for (const slug of Object.keys(ROM_META)) {
    const meta = getRecompilationRomMeta(slug);
    if (!meta || !isFolderRom(meta)) continue;
    const installDirectory = await getRecompilationInstallDirectory(slug);
    const marker = await readInstallMarker(installDirectory).catch(() => null);
    if (marker?.objectId !== objectId) continue;
    const folder = await getRecompilationGameFolder(objectId, slug);
    if (folder) folders.push(folder);
  }
  return folders;
};

export const getRecompilationChosenTitleId = async (ref: RecompilationRef) => {
  const folder = await getRecompilationGameFolder(ref.objectId, ref.slug);
  return folder ? readTitleId(folder) : null;
};
