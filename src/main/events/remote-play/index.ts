import { ipcMain, shell } from "electron";
import { isValidSteamAppId } from "@shared";
import type { SendRemotePlayInviteParams } from "@types";
import {
  parseSteamRemotePlayInvite,
  SteamRemotePlayService,
} from "@main/services/remote-play/steam-remote-play-service";

ipcMain.handle("isSteamRunning", () => SteamRemotePlayService.isSteamRunning());

ipcMain.handle(
  "openSteamRemotePlayGame",
  async (_event, steamAppId: string) => {
    if (!isValidSteamAppId(steamAppId)) return false;
    try {
      await shell.openExternal(`steam://run/${steamAppId}`);
      return true;
    } catch {
      return false;
    }
  }
);

ipcMain.handle("validateSteamRemotePlayInvite", (_event, value: string) =>
  parseSteamRemotePlayInvite(value)
);

ipcMain.handle(
  "sendRemotePlayInvite",
  (_event, params: SendRemotePlayInviteParams) =>
    SteamRemotePlayService.sendRemotePlayInvite(params)
);
