import { ipcRenderer } from "electron";

export const systemSettings2Api = {
  rollbackGameUpdate: (gameId: string) =>
    ipcRenderer.invoke("rollbackGameUpdate", gameId) as Promise<boolean>,
  cleanupGameUpdateBackup: (gameId: string) =>
    ipcRenderer.invoke("cleanupGameUpdateBackup", gameId) as Promise<boolean>,
};
