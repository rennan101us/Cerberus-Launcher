import { registerEvent } from "../register-event";
import { WindowManager } from "@main/services";
import {
  MacOSHeadlessSteamService,
  getPendingSteamUpdates,
} from "@main/services/crossover/macos-headless-steam";

const getSteamBridgeStatus = async (_event: Electron.IpcMainInvokeEvent) => {
  return MacOSHeadlessSteamService.getStatus();
};

const provisionHeadlessSteam = async (_event: Electron.IpcMainInvokeEvent) => {
  return MacOSHeadlessSteamService.provisionHeadlessSteam((progress) => {
    WindowManager.mainWindow?.webContents.send(
      "on-steam-bridge-progress",
      progress
    );
  });
};

const getSteamPendingUpdates = async (_event: Electron.IpcMainInvokeEvent) => {
  return getPendingSteamUpdates();
};

const triggerSteamGameUpdate = async (
  _event: Electron.IpcMainInvokeEvent,
  steamAppId: string
) => {
  return MacOSHeadlessSteamService.triggerGameUpdateOrInstall(steamAppId);
};

registerEvent("getSteamBridgeStatus", getSteamBridgeStatus);
registerEvent("provisionHeadlessSteam", provisionHeadlessSteam);
registerEvent("getSteamPendingUpdates", getSteamPendingUpdates);
registerEvent("triggerSteamGameUpdate", triggerSteamGameUpdate);
