import { registerEvent } from "../../register-event";
import type { GameShop } from "@types";
import { openGameInstallerForGame } from "./open-game-installer-part-4";

registerEvent(
  "openGameInstaller",
  (_event, shop: GameShop, objectId: string) =>
    openGameInstallerForGame(shop, objectId)
);
