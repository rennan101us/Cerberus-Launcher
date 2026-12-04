import type { GameModItem, GameShop } from "@types";
import { registerEvent } from "../register-event";
import { GameModsService } from "@main/services/mods/game-mods-service";

const modsSearch = async (
  _event: Electron.IpcMainInvokeEvent,
  shop: GameShop,
  objectId: string,
  gameTitle: string
) => GameModsService.searchCompatibleMods(shop, objectId, gameTitle);

const modsInstall = async (
  _event: Electron.IpcMainInvokeEvent,
  shop: GameShop,
  objectId: string,
  mod: GameModItem
) => GameModsService.installMod(shop, objectId, mod);

const modsUninstall = async (
  _event: Electron.IpcMainInvokeEvent,
  shop: GameShop,
  objectId: string,
  modId: string
) => GameModsService.uninstallMod(shop, objectId, modId);

registerEvent("modsSearch", modsSearch);
registerEvent("modsInstall", modsInstall);
registerEvent("modsUninstall", modsUninstall);
