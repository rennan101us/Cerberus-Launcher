import { updateGameRecord } from "@main/services/game-record-updater";
import { registerEvent } from "../register-event";
import { gamesSublevel, levelKeys } from "@main/level";
import type { GameShop } from "@types";

const removeGameFromBacklog = async (
  _event: Electron.IpcMainInvokeEvent,
  shop: GameShop,
  objectId: string
) => {
  const gameKey = levelKeys.game(shop, objectId);

  const game = await gamesSublevel.get(gameKey);
  if (!game) return;

  try {
    await updateGameRecord(gameKey, {
      backlog: false,
    });
  } catch (error) {
    throw new Error(`Failed to update game backlog status: ${error}`);
  }
};

registerEvent("removeGameFromBacklog", removeGameFromBacklog);
