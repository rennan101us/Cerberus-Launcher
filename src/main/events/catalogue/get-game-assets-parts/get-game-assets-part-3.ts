import type { GameAssetsOptions, GameShop } from "@types";
import { registerEvent } from "../../register-event";
import { getGameAssets } from "./get-game-assets-part-2";

export const getGameAssetsEvent = async (
  _event: Electron.IpcMainInvokeEvent,
  objectId: string,
  shop: GameShop,
  options?: GameAssetsOptions
) => getGameAssets(objectId, shop, options);

registerEvent("getGameAssets", getGameAssetsEvent);
