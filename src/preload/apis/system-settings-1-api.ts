import { ipcRenderer, webUtils } from "electron";
import type { SystemPowerAction, GameShop, UserPreferences, AppUpdaterEvent, Theme, ArtworkAssetType } from "@types";
import { NATIVE_WINDOW_DECORATIONS_ARGUMENT } from "../../shared/window-layout";

export const systemSettings1Api = {
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return (file as File & { path?: string }).path ?? "";
    }
  },
  getUserPreferences: () => ipcRenderer.invoke("getUserPreferences"),
  updateUserPreferences: (preferences: Partial<UserPreferences>) =>
    ipcRenderer.invoke("updateUserPreferences", preferences),
  toggleTheme: () => ipcRenderer.invoke("toggleTheme"),
  getThemeMode: () => ipcRenderer.invoke("getThemeMode"),
  onUserPreferencesUpdated: (
    cb: (preferences: UserPreferences | null) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      preferences: UserPreferences | null
    ) => cb(preferences);
    ipcRenderer.on("on-user-preferences-updated", listener);
    return () =>
      ipcRenderer.removeListener("on-user-preferences-updated", listener);
  },
  updateCustomGame: (params: {
    shop: GameShop;
    objectId: string;
    title: string;
    iconUrl?: string;
    logoImageUrl?: string;
    libraryHeroImageUrl?: string;
    customCoverImageUrl?: string | null;
    originalIconPath?: string;
    originalLogoPath?: string;
    originalHeroPath?: string;
    customOriginalCoverPath?: string;
  }) => ipcRenderer.invoke("updateCustomGame", params),
  updateGameCustomAssets: (params: {
    shop: GameShop;
    objectId: string;
    title: string;
    customIconUrl?: string | null;
    customLogoImageUrl?: string | null;
    customHeroImageUrl?: string | null;
    customCoverImageUrl?: string | null;
    customOriginalIconPath?: string | null;
    customOriginalLogoPath?: string | null;
    customOriginalHeroPath?: string | null;
    customOriginalCoverPath?: string | null;
    customArtworkIds?: Partial<Record<ArtworkAssetType, number | null>>;
    clearArtworkTypes?: ArtworkAssetType[];
  }) => ipcRenderer.invoke("updateGameCustomAssets", params),
  updateExecutablePath: (
    shop: GameShop,
    objectId: string,
    executablePath: string | null
  ) =>
    ipcRenderer.invoke("updateExecutablePath", shop, objectId, executablePath),
  updateTrackingExecutablePaths: (
    shop: GameShop,
    objectId: string,
    trackingExecutablePaths: string[]
  ) =>
    ipcRenderer.invoke(
      "updateTrackingExecutablePaths",
      shop,
      objectId,
      trackingExecutablePaths
    ),
  updateLaunchOptions: (
    shop: GameShop,
    objectId: string,
    launchOptions: string | null
  ) => ipcRenderer.invoke("updateLaunchOptions", shop, objectId, launchOptions),
  verifyExecutablePathInUse: (executablePath: string) =>
    ipcRenderer.invoke("verifyExecutablePathInUse", executablePath),
  openGameInstallerPath: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("openGameInstallerPath", shop, objectId),
  openGameExecutablePath: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("openGameExecutablePath", shop, objectId),
  getGameSaveFolder: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getGameSaveFolder", shop, objectId),
  openGameSaveFolder: (
    shop: GameShop,
    objectId: string,
    saveFolderPath: string
  ) => ipcRenderer.invoke("openGameSaveFolder", shop, objectId, saveFolderPath),
  updateClassicsDisc: (
    shop: GameShop,
    objectId: string,
    patch: {
      selectedDiscPath?: string | null;
      dontAskDiscSelection?: boolean;
      platform?: string | null;
      addDisc?: {
        path: string;
        label: string;
        fileName: string;
        isExecutable?: boolean;
      };
      removeDiscPath?: string;
    }
  ) => ipcRenderer.invoke("updateClassicsDisc", shop, objectId, patch),
  deleteGameFolder: (
    shop: GameShop,
    objectId: string,
    options?: { deleteSourceArchive?: boolean; keepEpicUpdateFiles?: boolean }
  ) => ipcRenderer.invoke("deleteGameFolder", shop, objectId, options),
  checkFolderWritePermission: (path: string) =>
    ipcRenderer.invoke("checkFolderWritePermission", path),
  selectGameBackupPath: (
    shop: GameShop,
    objectId: string,
    backupPath: string | null
  ) => ipcRenderer.invoke("selectGameBackupPath", shop, objectId, backupPath),
  clipboard: {
    writeText: (text: string) =>
      ipcRenderer.invoke("clipboardWriteText", text) as Promise<void>,
  },
  openFolder: (folderPath: string) =>
    ipcRenderer.invoke("openFolder", folderPath),
  showOpenDialog: (options: Electron.OpenDialogOptions) =>
    ipcRenderer.invoke("showOpenDialog", options),
  showItemInFolder: (path: string) =>
    ipcRenderer.invoke("showItemInFolder", path),
  checkHomebrewFolderExists: () =>
    ipcRenderer.invoke("checkHomebrewFolderExists"),
  hasNativeWindowDecorations: process.argv.includes(
    NATIVE_WINDOW_DECORATIONS_ARGUMENT
  ),
  onAutoUpdaterEvent: (cb: (value: AppUpdaterEvent) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: AppUpdaterEvent
    ) => cb(value);

    ipcRenderer.on("autoUpdaterEvent", listener);

    return () => {
      ipcRenderer.removeListener("autoUpdaterEvent", listener);
    };
  },
  checkForUpdates: () => ipcRenderer.invoke("checkForUpdates"),
  restartAndInstallUpdate: () => ipcRenderer.invoke("restartAndInstallUpdate"),
  onAccountUpdated: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-account-updated", listener);
    return () => ipcRenderer.removeListener("on-account-updated", listener);
  },
  addCustomTheme: (theme: Theme) => ipcRenderer.invoke("addCustomTheme", theme),
  getAllCustomThemes: () => ipcRenderer.invoke("getAllCustomThemes"),
  deleteAllCustomThemes: () => ipcRenderer.invoke("deleteAllCustomThemes"),
  deleteCustomTheme: (themeId: string) =>
    ipcRenderer.invoke("deleteCustomTheme", themeId),
  updateCustomTheme: (themeId: string, code: string) =>
    ipcRenderer.invoke("updateCustomTheme", themeId, code),
  getCustomThemeById: (themeId: string) =>
    ipcRenderer.invoke("getCustomThemeById", themeId),
  getActiveCustomTheme: () => ipcRenderer.invoke("getActiveCustomTheme"),
  toggleCustomTheme: (themeId: string, isActive: boolean) =>
    ipcRenderer.invoke("toggleCustomTheme", themeId, isActive),
  getThemeSoundPath: (themeId: string) =>
    ipcRenderer.invoke("getThemeSoundPath", themeId),
  getThemeSoundDataUrl: (themeId: string) =>
    ipcRenderer.invoke("getThemeSoundDataUrl", themeId),
  openEditorWindow: (themeId: string) =>
    ipcRenderer.invoke("openEditorWindow", themeId),
  onCustomThemeUpdated: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-custom-theme-updated", listener);
    return () =>
      ipcRenderer.removeListener("on-custom-theme-updated", listener);
  },
  closeEditorWindow: (themeId?: string) =>
    ipcRenderer.invoke("closeEditorWindow", themeId),
  minimizeMainWindow: () => ipcRenderer.invoke("minimizeMainWindow"),
  toggleMaximizeMainWindow: () =>
    ipcRenderer.invoke("toggleMaximizeMainWindow"),
  closeMainWindow: () => ipcRenderer.invoke("closeMainWindow"),
  isMainWindowMaximized: () =>
    ipcRenderer.invoke("isMainWindowMaximized") as Promise<boolean>,
  onWindowMaximizeChange: (cb: (isMaximized: boolean) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      isMaximized: boolean
    ) => cb(isMaximized);
    ipcRenderer.on("on-window-maximize-change", listener);
    return () =>
      ipcRenderer.removeListener("on-window-maximize-change", listener);
  },
  executeSystemPowerAction: (action: SystemPowerAction) =>
    ipcRenderer.invoke("executeSystemPowerAction", action),
  showToastInMainWindow: (toast: {
    title: string;
    message?: string;
    type: "success" | "error" | "warning";
    duration?: number;
  }) => ipcRenderer.invoke("showToastInMainWindow", toast),
  openGameInMainWindow: (gamePath: string) =>
    ipcRenderer.invoke("openGameInMainWindow", gamePath),
  showGameLauncherWindow: () => ipcRenderer.invoke("showGameLauncherWindow"),
  closeGameLauncherWindow: () => ipcRenderer.invoke("closeGameLauncherWindow"),
  openMainWindow: () => ipcRenderer.invoke("openMainWindow"),
  isMainWindowOpen: () => ipcRenderer.invoke("isMainWindowOpen"),
  controllersGetState: () => ipcRenderer.invoke("controllersGetState"),
  controllersExportMappings: () =>
    ipcRenderer.invoke("controllersExportMappings"),
  controllersResetBluetoothDaemon: () =>
    ipcRenderer.invoke("controllersResetBluetoothDaemon"),
  controllersGetBluetoothDiagnostics: () =>
    ipcRenderer.invoke("controllersGetBluetoothDiagnostics"),
  icloudSetCustomSavePath: (
    shop: GameShop,
    objectId: string,
    customPath: string | null
  ) =>
    ipcRenderer.invoke("icloudSetCustomSavePath", shop, objectId, customPath),
  icloudOpenSaveFolder: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("icloudOpenSaveFolder", shop, objectId),
  storesUpdateGeForceNowSettings: (
    partial: Partial<import("@types").GeForceNowSettings>
  ) => ipcRenderer.invoke("storesUpdateGeForceNowSettings", partial),
  storesFocusStreamWindow: (gameKey?: string) =>
    ipcRenderer.invoke("storesFocusStreamWindow", gameKey),
  onStoreAccountsUpdated: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("on-store-accounts-updated", listener);
    return () =>
      ipcRenderer.removeListener("on-store-accounts-updated", listener);
  },
  checkGameUpdates: () =>
    ipcRenderer.invoke("checkGameUpdates") as Promise<
      Array<{
        gameId: string;
        title: string;
        installedVersion: string | null;
        latestAvailableVersion: string;
        updateSourceUrl: string;
      }>
    >,
};
