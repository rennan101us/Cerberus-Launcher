import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { emulators } from "@main/services";
import { SevenZip } from "@main/services/7zip";
import { levelKeys, ps1MemoryCardSavesSublevel, ps2MemoryCardSavesSublevel } from "@main/level";
import type { EmulationBackupProgress, EmulationCloudSave, EmulationSavePlatform, EmulationSaveMetadata, MemoryCardSaveRecord } from "@types";
import type { DiscoveredEmulationFileSave } from "@main/services/emulators/emulation-file-saves";
import { buildLocalLaunchboxAssetIndex, findUniqueLocalAssetBySkuPrefix } from "../memcard-local-assets";

export const BACKUP_PROGRESS_CHANNEL = "on-emulation-backup-progress";

export const MIN_WII_DATA_BIN_SIZE = 0xf140;

export type FileSavePlatform = Extract<
  EmulationSavePlatform,
  "psp" | "gamecube" | "wii"
>;

export const activeBackups = new Map<string, EmulationBackupProgress>();

export const backupKey = (platform: EmulationSavePlatform, cardFilePath: string) =>
  `${platform}:${cardFilePath}`;

export const sanitize = (name: string): string =>
  (name.replace(/[^A-Za-z0-9._-]/g, "_") || "save").slice(0, 240);

export const getRecord = (
  platform: EmulationSavePlatform,
  cardFilePath: string,
  folderName: string
): Promise<MemoryCardSaveRecord | undefined> => {
  if (platform === "ps2") {
    return ps2MemoryCardSavesSublevel
      .get(levelKeys.ps2MemoryCardSave(cardFilePath, folderName))
      .catch(() => undefined);
  }
  return ps1MemoryCardSavesSublevel
    .get(levelKeys.ps1MemoryCardSave(cardFilePath, folderName))
    .catch(() => undefined);
};

export const getFileSaveRecord = async (
  platform: FileSavePlatform,
  sourcePath: string,
  saveIdentity: string
) => {
  const config = await emulators.getEmulatorConfig(
    emulators.emulationSavePlatformToSystem(platform)
  );
  if (!config.executablePath) return null;
  const saves = await emulators.discoverEmulationFileSaves(
    platform,
    config.executablePath
  );
  return (
    saves.find(
      (save) =>
        save.sourcePath === sourcePath && save.saveIdentity === saveIdentity
    ) ?? null
  );
};

export const buildArtifact = async (
  platform: EmulationSavePlatform,
  cardFilePath: string,
  folderName: string
): Promise<{ buffer: Buffer; ext: "psu" | "mcs" } | null> => {
  if (platform === "ps2") {
    const contents = await emulators.readSaveContents(cardFilePath, folderName);
    if (!contents) return null;
    return { buffer: emulators.buildPsuBuffer(contents), ext: "psu" };
  }
  const contents = await emulators.readPs1SaveContents(
    cardFilePath,
    folderName
  );
  if (!contents) return null;
  return { buffer: emulators.buildMcsBuffer(contents), ext: "mcs" };
};

export const buildFileSaveArtifact = async (
  platform: FileSavePlatform,
  discovered: DiscoveredEmulationFileSave
): Promise<{ buffer: Buffer; fileName: string }> => {
  if (platform === "gamecube") {
    return {
      buffer: await fs.readFile(discovered.sourcePath),
      fileName: path.basename(discovered.sourcePath),
    };
  }

  if (platform === "wii") {
    if (discovered.metadata.artifactFormat !== "dolphin-wii-data-bin") {
      throw new Error("Invalid Dolphin Wii save metadata");
    }
    return {
      buffer: await emulators.buildDolphinWiiDataBin(
        discovered.sourcePath,
        discovered.metadata.titleId
      ),
      fileName: "data.bin",
    };
  }

  if (discovered.metadata.artifactFormat !== "ppsspp-savedata-zip") {
    throw new Error("Invalid PPSSPP save metadata");
  }

  const temporaryDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), "hydra-ppsspp-save-")
  );
  try {
    const fileName = `${sanitize(discovered.metadata.savedataDirectory)}.zip`;
    const archivePath = path.join(temporaryDirectory, fileName);
    const stagingPath = path.join(temporaryDirectory, "staging");
    await fs.mkdir(stagingPath);
    await fs.cp(
      discovered.sourcePath,
      path.join(stagingPath, discovered.metadata.savedataDirectory),
      { recursive: true }
    );
    await SevenZip.createZip({
      sourcePath: stagingPath,
      destinationPath: archivePath,
    });
    return { buffer: await fs.readFile(archivePath), fileName };
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
  }
};

export const uploadFileSave = async (
  platform: FileSavePlatform,
  sourcePath: string,
  saveIdentity: string
): Promise<EmulationCloudSave> => {
  const discovered = await getFileSaveRecord(
    platform,
    sourcePath,
    saveIdentity
  );
  if (!discovered) throw new Error(`Could not find save "${saveIdentity}"`);

  const localAssets = await buildLocalLaunchboxAssetIndex();
  const normalizedSku = emulators.normalizeSku(discovered.sku);
  const remoteAssets = localAssets.has(normalizedSku)
    ? null
    : await emulators.fetchShopDetailsForSkus([discovered.sku]);
  const remoteEntry = remoteAssets?.get(normalizedSku);
  let assets = localAssets.get(normalizedSku);
  let matchedSku = normalizedSku;
  if (!assets && platform === "wii") {
    const candidate = findUniqueLocalAssetBySkuPrefix(
      localAssets,
      normalizedSku,
      6
    );
    if (candidate) {
      assets = candidate.assets;
      matchedSku = candidate.sku;
    }
  }
  if (!assets && remoteEntry) {
    assets = emulators.mapEntryToAssets(remoteEntry);
  }
  if (!assets) {
    throw new Error(`Could not map save "${saveIdentity}" to a catalogue game`);
  }

  const config = await emulators.getEmulatorConfig(
    emulators.emulationSavePlatformToSystem(platform)
  );
  const artifact = await buildFileSaveArtifact(platform, discovered);
  const metadata =
    platform === "wii" &&
    discovered.metadata.artifactFormat === "dolphin-wii-data-bin" &&
    matchedSku.length === 6
      ? { ...discovered.metadata, gameId: matchedSku }
      : discovered.metadata;
  return emulators.uploadEmulationSave({
    platform,
    emulator: emulators.toEmulationSaveEmulator(config.binary),
    shop: "launchbox",
    objectId: assets.objectId,
    saveIdentity: discovered.saveIdentity,
    fileName: artifact.fileName,
    label: assets.title || discovered.saveIdentity,
    localLastModifiedAt: new Date(discovered.modifiedAt).toISOString(),
    buffer: artifact.buffer,
    metadata: metadata as EmulationSaveMetadata,
  });
};

export const uploadOne = async (
  platform: EmulationSavePlatform,
  cardFilePath: string,
  folderName: string
): Promise<EmulationCloudSave> => {
  if (platform === "psp" || platform === "gamecube" || platform === "wii") {
    return uploadFileSave(platform, cardFilePath, folderName);
  }

  const config = await emulators.getEmulatorConfig(platform);
  const record = await getRecord(platform, cardFilePath, folderName);
  const artifact = await buildArtifact(platform, cardFilePath, folderName);
  if (!artifact) throw new Error(`Could not read save "${folderName}"`);

  const title = record?.title ?? folderName;
  const lastModified = record?.modifiedAt || record?.detectedAt || 0;

  return emulators.uploadEmulationSave({
    platform,
    emulator: emulators.toEmulationSaveEmulator(config.binary),
    shop: record?.objectId ? "launchbox" : null,
    objectId: record?.objectId ?? null,
    saveIdentity: folderName,
    fileName: `${sanitize(title)}.${artifact.ext}`,
    label: title,
    localLastModifiedAt: new Date(lastModified || Date.now()).toISOString(),
    buffer: artifact.buffer,
  });
};

export const uploadEmulationSave = async (
  _event: Electron.IpcMainInvokeEvent,
  platform: EmulationSavePlatform,
  cardFilePath: string,
  folderName: string
): Promise<EmulationCloudSave> => {
  return uploadOne(platform, cardFilePath, folderName);
};
