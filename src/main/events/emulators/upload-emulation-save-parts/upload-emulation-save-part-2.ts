import { promises as fs } from "node:fs";
import { registerEvent } from "../../register-event";
import { WindowManager, emulators, logger } from "@main/services";
import { gamesShopCacheSublevel, ps1MemoryCardSavesSublevel, ps2MemoryCardSavesSublevel } from "@main/level";
import type { EmulationBackupProgress, EmulationCloudSave, EmulationSavePlatform, EmulationSaveMetadata } from "@types";
import { MIN_WII_DATA_BIN_SIZE, uploadEmulationSave, backupKey, activeBackups, BACKUP_PROGRESS_CHANNEL, uploadOne } from "./upload-emulation-save-part-1";

export const uploadWiiEmulationSave = async (
  _event: Electron.IpcMainInvokeEvent,
  dataBinPath: string,
  objectId: string
): Promise<EmulationCloudSave> => {
  const identity = emulators.parseDolphinWiiExportPath(dataBinPath);
  if (!identity) {
    throw new Error(
      "Select Dolphin's private/wii/title/<game>/data.bin export"
    );
  }
  const stat = await fs.stat(dataBinPath);
  if (!stat.isFile() || stat.size < MIN_WII_DATA_BIN_SIZE) {
    throw new Error("The selected Wii data.bin is empty or unreadable");
  }

  const cachedEntries = await gamesShopCacheSublevel.iterator().all();
  const details = cachedEntries.find(
    ([key, value]) =>
      key.startsWith("launchbox:") && value.objectId === objectId
  )?.[1];
  const normalizedSkus = (details?.skus ?? []).map((sku) =>
    emulators.normalizeSku(sku)
  );
  const gameId = normalizedSkus.find(
    (sku) => sku.length === 6 && sku.startsWith(identity.gameCode)
  );
  if (normalizedSkus.some((sku) => sku.length === 6) && !gameId) {
    throw new Error("The selected Wii save belongs to a different game");
  }

  const config = await emulators.getEmulatorConfig("dolphin");
  const metadata: EmulationSaveMetadata = {
    schemaVersion: 1,
    artifactFormat: "dolphin-wii-data-bin",
    titleId: identity.titleId,
    ...(gameId ? { gameId } : {}),
  };
  return emulators.uploadEmulationSave({
    platform: "wii",
    emulator: emulators.toEmulationSaveEmulator(config.binary),
    shop: "launchbox",
    objectId,
    saveIdentity: identity.titleId,
    fileName: `${identity.titleId}.bin`,
    label: gameId ?? identity.gameCode,
    localLastModifiedAt: new Date(stat.mtimeMs).toISOString(),
    buffer: await fs.readFile(dataBinPath),
    metadata,
  });
};

export const uploadEmulationSavesForCard = async (
  _event: Electron.IpcMainInvokeEvent,
  platform: EmulationSavePlatform,
  cardFilePath: string
): Promise<{ uploaded: number; total: number }> => {
  const sublevel =
    platform === "ps2"
      ? ps2MemoryCardSavesSublevel
      : ps1MemoryCardSavesSublevel;
  const records = (await sublevel.values().all()).filter(
    (r) => r.cardFilePath === cardFilePath
  );

  const total = records.length;
  let uploaded = 0;
  let failed = 0;

  const key = backupKey(platform, cardFilePath);
  const emit = (currentLabel: string | null) => {
    const payload = {
      platform,
      cardFilePath,
      processed: uploaded + failed,
      uploaded,
      failed,
      total,
      currentLabel,
    } satisfies EmulationBackupProgress;

    if (payload.processed >= total) activeBackups.delete(key);
    else activeBackups.set(key, payload);

    WindowManager.sendToAppWindows(BACKUP_PROGRESS_CHANNEL, payload);
  };

  for (const record of records) {
    emit(record.title ?? record.folderName);
    try {
      await uploadOne(platform, cardFilePath, record.folderName);
      uploaded += 1;
    } catch (err) {
      failed += 1;
      logger.error("Failed to back up emulation save", {
        folderName: record.folderName,
        err,
      });
    }
  }
  emit(null);

  return { uploaded, total };
};

export const getActiveEmulationBackups = async (): Promise<
  EmulationBackupProgress[]
> => Array.from(activeBackups.values());

registerEvent("uploadEmulationSave", uploadEmulationSave);

registerEvent("uploadWiiEmulationSave", uploadWiiEmulationSave);

registerEvent("uploadEmulationSavesForCard", uploadEmulationSavesForCard);

registerEvent("getActiveEmulationBackups", getActiveEmulationBackups);
