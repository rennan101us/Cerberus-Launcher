import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { shell } from "electron";
import { registerEvent } from "../../register-event";
import { emulators, logger } from "@main/services";
import type { EmulationSaveMetadata, EmulationSavePlatform, MemcardRestoreResult } from "@types";
import { restoreTargets, isPspMetadata, restorePpssppSave, isGamecubeMetadata, isWiiMetadata, getMemcardRestoreTargets } from "./restore-emulation-save-part-1";
import type { EmulationSaveMetadataInput } from "./restore-emulation-save-part-1";

export const restoreGamecubeSave = async (
  bytes: Buffer,
  targetDirectory: string,
  metadata: Extract<EmulationSaveMetadata, { artifactFormat: "dolphin-gci" }>,
  sourceFileName?: string
): Promise<void> => {
  await fs.mkdir(targetDirectory, { recursive: true });
  const targetFileName =
    sourceFileName &&
    path.basename(sourceFileName) === sourceFileName &&
    sourceFileName.toLowerCase().endsWith(".gci")
      ? sourceFileName
      : `${metadata.gameId}-${metadata.internalFileName.replace(
          /[^A-Za-z0-9._-]/g,
          "_"
        )}.gci`;
  const targetPath = path.join(targetDirectory, targetFileName);
  const temporaryPath = path.join(
    targetDirectory,
    `.hydra-${randomUUID()}.gci`
  );
  const backupPath = `${targetPath}.hydra-backup-${Date.now()}`;
  let backedUp = false;
  try {
    await fs.writeFile(temporaryPath, bytes);
    const gameId = emulators.parseGciGameId(bytes.subarray(0, 6));
    const internalFileName = emulators.parseGciInternalFileName(
      bytes.subarray(0, 0x40)
    );
    if (
      gameId !== metadata.gameId.toUpperCase() ||
      internalFileName !== metadata.internalFileName
    ) {
      throw new Error("The GameCube save does not match its metadata");
    }
    try {
      await fs.copyFile(targetPath, backupPath);
      backedUp = true;
      await fs.unlink(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await fs.rename(temporaryPath, targetPath);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true }).catch(() => {});
    if (backedUp) await fs.copyFile(backupPath, targetPath).catch(() => {});
    if (backedUp) await fs.rm(backupPath, { force: true }).catch(() => {});
    throw error;
  }
};

export const restoreWiiSaveExport = async (
  bytes: Buffer,
  targetDirectory: string,
  metadata: Extract<
    EmulationSaveMetadata,
    { artifactFormat: "dolphin-wii-data-bin" }
  >
): Promise<string> => {
  const gameCode = Buffer.from(metadata.titleId.slice(8), "hex").toString(
    "ascii"
  );
  if (!/^[A-Za-z0-9]{4}$/.test(gameCode)) {
    throw new Error("Invalid Wii save title ID");
  }

  await fs.mkdir(targetDirectory, { recursive: true });
  const exportRoot = await fs.mkdtemp(
    path.join(targetDirectory, `${metadata.titleId}-`)
  );
  const outputPath = path.join(
    exportRoot,
    "private",
    "wii",
    "title",
    gameCode,
    "data.bin"
  );
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, bytes, { flag: "wx" });
  shell.showItemInFolder(outputPath);
  return outputPath;
};

export const FILE_SAVE_PLATFORMS = new Set<EmulationSavePlatform>([
  "psp",
  "gamecube",
  "wii",
]);

export const assertValidRestoreDestination = async (
  platform: EmulationSavePlatform,
  metadata: EmulationSaveMetadataInput,
  targetCardFilePath: string
): Promise<void> => {
  if (!FILE_SAVE_PLATFORMS.has(platform)) return;
  const allowedTargets = await restoreTargets(platform, metadata);
  const isAllowed = allowedTargets.some(
    (target) => target.cardFilePath === targetCardFilePath
  );
  if (!isAllowed) {
    throw new Error("Invalid emulator save restore destination");
  }
};

export const restoreFileSave = async (
  platform: EmulationSavePlatform,
  bytes: Buffer,
  targetCardFilePath: string,
  metadata: EmulationSaveMetadataInput,
  sourceFileName?: string
): Promise<MemcardRestoreResult | null> => {
  if (platform === "psp") {
    if (!isPspMetadata(metadata)) {
      throw new Error("Invalid PPSSPP save metadata");
    }
    await restorePpssppSave(bytes, targetCardFilePath, metadata);
    return { ok: true };
  }

  if (platform === "gamecube") {
    if (!isGamecubeMetadata(metadata)) {
      throw new Error("Invalid GameCube save metadata");
    }
    await restoreGamecubeSave(
      bytes,
      targetCardFilePath,
      metadata,
      sourceFileName
    );
    return { ok: true };
  }

  if (platform === "wii") {
    if (!isWiiMetadata(metadata)) {
      throw new Error("Invalid Wii save metadata");
    }
    const location = await restoreWiiSaveExport(
      bytes,
      targetCardFilePath,
      metadata
    );
    return { ok: true, reason: "manual-import-required", location };
  }

  return null;
};

export const restoreMemoryCardSave = async (
  platform: EmulationSavePlatform,
  bytes: Buffer,
  targetCardFilePath: string,
  saveId: string
): Promise<MemcardRestoreResult> => {
  const result =
    platform === "ps2"
      ? await emulators.importPsuIntoCard(targetCardFilePath, bytes)
      : await emulators.importMcsIntoCard(targetCardFilePath, bytes);
  if (!result.ok) {
    logger.error(
      "Failed to restore emulation save",
      { platform, saveId, targetCardFilePath, reason: result.reason },
      result.error
    );
  }
  return { ok: result.ok, error: result.error, reason: result.reason };
};

export const restoreEmulationSave = async (
  _event: Electron.IpcMainInvokeEvent,
  platform: EmulationSavePlatform,
  saveId: string,
  targetCardFilePath: string,
  metadata: EmulationSaveMetadataInput = null,
  sourceFileName?: string
): Promise<MemcardRestoreResult> => {
  try {
    await assertValidRestoreDestination(platform, metadata, targetCardFilePath);
    const bytes = await emulators.downloadEmulationSaveBytes(saveId);
    const fileSaveResult = await restoreFileSave(
      platform,
      bytes,
      targetCardFilePath,
      metadata,
      sourceFileName
    );
    if (fileSaveResult) return fileSaveResult;
    return restoreMemoryCardSave(platform, bytes, targetCardFilePath, saveId);
  } catch (err) {
    logger.error("Failed to restore emulation save", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
};

registerEvent("getMemcardRestoreTargets", getMemcardRestoreTargets);

registerEvent("restoreEmulationSave", restoreEmulationSave);
