import { ipcRenderer } from "electron";
import type { GameShop, EmulatorSystem } from "@types";

export const emulation3Api = {
  getEmulatorRomExtensions: (system: EmulatorSystem) =>
    ipcRenderer.invoke("getEmulatorRomExtensions", system),
  removeGameFromLibrary: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("removeGameFromLibrary", shop, objectId),
  onArchiveDeletionPrompt: (cb: (archivePaths: string[]) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      archivePaths: string[]
    ) => cb(archivePaths);
    ipcRenderer.on("on-archive-deletion-prompt", listener);
    return () =>
      ipcRenderer.removeListener("on-archive-deletion-prompt", listener);
  },
  linkRetroAchievementsEmulatorAccount: (username: string, password: string) =>
    ipcRenderer.invoke(
      "linkRetroAchievementsEmulatorAccount",
      username,
      password
    ),
  importThemeSoundFromStore: (
    themeId: string,
    themeName: string,
    storeUrl: string
  ) =>
    ipcRenderer.invoke(
      "importThemeSoundFromStore",
      themeId,
      themeName,
      storeUrl
    ),
  returnToLauncherFromGame: () => ipcRenderer.invoke("returnToLauncherFromGame"),
};
