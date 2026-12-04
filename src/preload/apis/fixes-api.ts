import { ipcRenderer } from "electron";
import type { ApplyFixResult, GameFixStatus, GameShop } from "@types";

export const fixesApi = {
  getGameFixStatus: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getGameFixStatus", shop, objectId) as Promise<GameFixStatus>,

  applyCuratedGameFix: (shop: GameShop, objectId: string, fixId?: string) =>
    ipcRenderer.invoke("applyCuratedGameFix", shop, objectId, fixId) as Promise<ApplyFixResult>,

  applyCustomZipGameFix: (shop: GameShop, objectId: string, zipPath: string) =>
    ipcRenderer.invoke("applyCustomZipGameFix", shop, objectId, zipPath) as Promise<ApplyFixResult>,

  rollbackGameFix: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("rollbackGameFix", shop, objectId) as Promise<{
      success: boolean;
      message: string;
    }>,
};
