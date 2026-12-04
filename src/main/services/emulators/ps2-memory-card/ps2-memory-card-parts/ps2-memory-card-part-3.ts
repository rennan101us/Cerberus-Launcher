import type { Ps2CardInfo, Ps2SaveContents } from "../types";
import { Ps2MemoryCard } from "./ps2-memory-card-part-2";

export const listSaves = async (
  filePath: string
): Promise<Ps2CardInfo | null> => {
  const card = await Ps2MemoryCard.open(filePath);
  if (!card) return null;
  try {
    const saves = await card.listSaves();
    return {
      filePath,
      hasEcc: card.hasEcc,
      rawPageSize: card.rawPageSize,
      superblock: card.sb,
      saves,
    };
  } catch {
    return null;
  } finally {
    await card.close();
  }
};

export const readSaveContents = async (
  filePath: string,
  folderName: string
): Promise<Ps2SaveContents | null> => {
  const card = await Ps2MemoryCard.open(filePath);
  if (!card) return null;
  try {
    return await card.readSaveContents(folderName);
  } catch {
    return null;
  } finally {
    await card.close();
  }
};
