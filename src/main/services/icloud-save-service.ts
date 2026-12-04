import fs from "node:fs";
import { shell } from "electron";
import type { GameShop } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { ICloudSaveServiceLayer2 } from "./icloud-save-service-parts/icloud-save-service-layer-2";
import { getCerberusICloudRoot } from "./icloud-save-service-parts/icloud-save-service-shared";
export * from "./icloud-save-service-parts/icloud-save-service-shared";

export class ICloudSaveService extends ICloudSaveServiceLayer2 {
  public static async setAutoSync(
    shop: GameShop,
    objectId: string,
    enabled: boolean
  ): Promise<void> {
    const key = levelKeys.game(shop, objectId);
    const game = await gamesSublevel.get(key).catch(() => undefined);
    if (!game) return;
    await gamesSublevel.put(key, { ...game, automaticCloudSync: enabled });
  }

  public static async openICloudFolder(
    shop: GameShop,
    objectId: string
  ): Promise<void> {
    const folder = await this.getGameFolder(shop, objectId);
    if (fs.existsSync(folder)) {
      await shell.openPath(folder);
    } else {
      const root = getCerberusICloudRoot();
      fs.mkdirSync(root, { recursive: true });
      await shell.openPath(root);
    }
  }
}
