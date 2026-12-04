import { ipcRenderer } from "electron";

export const fileExplorerApi = {
  readDirectory: (path: string) => ipcRenderer.invoke("readDirectory", path),
  getPathInfo: (path: string) => ipcRenderer.invoke("getPathInfo", path),
  listDrives: () => ipcRenderer.invoke("listDrives"),
};
