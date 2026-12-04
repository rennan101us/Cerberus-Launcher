import { ipcMain } from "electron";
import type { GameShop } from "@types";
import { GameFixService } from "@main/services/fixes/game-fix-service";

ipcMain.handle(
  "getGameFixStatus",
  async (_event, shop: GameShop, objectId: string) => {
    return GameFixService.getStatus(shop, objectId);
  }
);

ipcMain.handle(
  "applyCuratedGameFix",
  async (_event, shop: GameShop, objectId: string, fixId?: string) => {
    return GameFixService.applyCuratedFix(shop, objectId, fixId);
  }
);

ipcMain.handle(
  "applyCustomZipGameFix",
  async (_event, shop: GameShop, objectId: string, zipPath: string) => {
    return GameFixService.applyCustomZipFix(shop, objectId, zipPath);
  }
);

ipcMain.handle(
  "rollbackGameFix",
  async (_event, shop: GameShop, objectId: string) => {
    return GameFixService.rollbackFix(shop, objectId);
  }
);
