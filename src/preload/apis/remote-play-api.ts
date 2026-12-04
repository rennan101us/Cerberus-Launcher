import { ipcRenderer } from "electron";
import type {
  SendRemotePlayInviteParams,
  SendRemotePlayInviteResult,
} from "@types";

export const remotePlayApi = {
  isSteamRunning: (): Promise<boolean> => ipcRenderer.invoke("isSteamRunning"),
  openSteamRemotePlayGame: (steamAppId: string): Promise<boolean> =>
    ipcRenderer.invoke("openSteamRemotePlayGame", steamAppId),
  validateSteamRemotePlayInvite: (value: string): Promise<string | null> =>
    ipcRenderer.invoke("validateSteamRemotePlayInvite", value),
  sendRemotePlayInvite: (
    params: SendRemotePlayInviteParams
  ): Promise<SendRemotePlayInviteResult> =>
    ipcRenderer.invoke("sendRemotePlayInvite", params),
};
