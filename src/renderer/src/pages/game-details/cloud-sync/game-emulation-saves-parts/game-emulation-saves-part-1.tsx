import type { EmulationSavePlatform, MemoryCardSaveRecord } from "@types";

export interface GameEmulationSavesProps {
  platform: EmulationSavePlatform;
  objectId: string;
}

export const recordKey = (record: MemoryCardSaveRecord): string =>
  `${record.cardFilePath}::${record.folderName}`;

export const listLocalSaves = (
  platform: EmulationSavePlatform
): Promise<MemoryCardSaveRecord[]> => {
  if (platform === "ps2") return window.electron.listPs2MemcardSaves();
  if (platform === "ps1") return window.electron.listPs1MemcardSaves();
  return window.electron.listLocalEmulationSaves(platform);
};
