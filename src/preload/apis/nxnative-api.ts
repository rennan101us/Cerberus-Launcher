import { ipcRenderer } from "electron";

export const nxnativeApi = {
  nxGetRepoStatus: (fetchRemote?: boolean) =>
    ipcRenderer.invoke("nxGetRepoStatus", fetchRemote),
  nxCloneRepo: (destinationPath?: string) =>
    ipcRenderer.invoke("nxCloneRepo", destinationPath),
  nxSyncUpstreamNxnative: () => ipcRenderer.invoke("nxSyncUpstreamNxnative"),
  nxSyncUpstreamNx2Android: () =>
    ipcRenderer.invoke("nxSyncUpstreamNx2Android"),
  nxGetResolvedPaths: () => ipcRenderer.invoke("nxGetResolvedPaths"),
  nxApplyCacheRootPreset: (
    mode: "app-adjacent" | "custom",
    customRoot?: string,
    includeOutput?: boolean
  ) =>
    ipcRenderer.invoke(
      "nxApplyCacheRootPreset",
      mode,
      customRoot,
      includeOutput
    ),
  nxCheckAndroidProfileSupport: (titleId: string) =>
    ipcRenderer.invoke("nxCheckAndroidProfileSupport", titleId),
  nxMigrateAppSupportFolder: (sourceDir: string, targetDir: string) =>
    ipcRenderer.invoke("nxMigrateAppSupportFolder", sourceDir, targetDir),
  nxGetSystemHardwareInfo: () => ipcRenderer.invoke("nxGetSystemHardwareInfo"),
  nxRevealInFinder: (targetPath: string) =>
    ipcRenderer.invoke("nxRevealInFinder", targetPath),
  nxGetCompatibleGames: (forceRefresh?: boolean) =>
    ipcRenderer.invoke("nxGetCompatibleGames", forceRefresh),
  nxRefreshCompatibleGames: () =>
    ipcRenderer.invoke("nxRefreshCompatibleGames"),
  nxSyncSwitchSources: () => ipcRenderer.invoke("nxSyncSwitchSources"),
  nxResolveGameStreams: (titleId: string) =>
    ipcRenderer.invoke("nxResolveGameStreams", titleId),
  nxResolveLiveGameStreams: (
    titleId: string,
    title: string,
    generation: "switch1" | "switch2"
  ) =>
    ipcRenderer.invoke("nxResolveLiveGameStreams", titleId, title, generation),
  nxStartSwitchGameDownload: (params: Record<string, unknown>) =>
    ipcRenderer.invoke("nxStartSwitchGameDownload", params),
  nxOpenExternalUrl: (url: string) =>
    ipcRenderer.invoke("nxOpenExternalUrl", url),
  nxScanLibraryAndRoms: () => ipcRenderer.invoke("nxScanLibraryAndRoms"),
  nxGetRomDetailsForGame: (shop: "switch1" | "switch2", objectId: string) =>
    ipcRenderer.invoke("nxGetRomDetailsForGame", shop, objectId),
  nxSelectRomForGameDialog: (shop: "switch1" | "switch2", objectId: string) =>
    ipcRenderer.invoke("nxSelectRomForGameDialog", shop, objectId),
  nxGetHubStatus: () => ipcRenderer.invoke("nxGetHubStatus"),
  nxDeployToIosHub: (params: Record<string, unknown>) =>
    ipcRenderer.invoke("nxDeployToIosHub", params),
  nxOpenXcodeAccounts: () => ipcRenderer.invoke("nxOpenXcodeAccounts"),
  nxGetBuildEstimate: (params: Record<string, unknown>) =>
    ipcRenderer.invoke("nxGetBuildEstimate", params),
  nxGetMetalToolchainInfo: () => ipcRenderer.invoke("nxGetMetalToolchainInfo"),
  nxListIosDevicesAndTeams: (force?: boolean) =>
    ipcRenderer.invoke("nxListIosDevicesAndTeams", force),
  nxStartPortBuild: (options: Record<string, unknown>) =>
    ipcRenderer.invoke("nxStartPortBuild", options),
  nxCancelPortBuild: () => ipcRenderer.invoke("nxCancelPortBuild"),
  nxGetActiveBuildJob: () => ipcRenderer.invoke("nxGetActiveBuildJob"),
  nxGetGameRuntimeConfig: (shop: "switch1" | "switch2", objectId: string) =>
    ipcRenderer.invoke("nxGetGameRuntimeConfig", shop, objectId),
  nxSaveGameRuntimeConfig: (
    shop: "switch1" | "switch2",
    objectId: string,
    config: Record<string, unknown>
  ) => ipcRenderer.invoke("nxSaveGameRuntimeConfig", shop, objectId, config),
  nxGetGameLanguages: (appPath: string) =>
    ipcRenderer.invoke("nxGetGameLanguages", appPath),
  nxLaunchSwitchGame: (shop: "switch1" | "switch2", objectId: string) =>
    ipcRenderer.invoke("nxLaunchSwitchGame", shop, objectId),
  nxListPresets: (titleId: string, gameTitle?: string) =>
    ipcRenderer.invoke("nxListPresets", titleId, gameTitle),
  nxSavePreset: (
    titleId: string,
    name: string,
    config: Record<string, unknown>,
    gameTitle?: string
  ) => ipcRenderer.invoke("nxSavePreset", titleId, name, config, gameTitle),
  nxDeletePreset: (titleId: string, presetName: string) =>
    ipcRenderer.invoke("nxDeletePreset", titleId, presetName),
  nxExportPresetDialog: (preset: Record<string, unknown>, gameTitle?: string) =>
    ipcRenderer.invoke("nxExportPresetDialog", preset, gameTitle),
  nxImportPresetDialog: (titleId: string, gameTitle?: string) =>
    ipcRenderer.invoke("nxImportPresetDialog", titleId, gameTitle),
  nxListMods: (titleId: string, appPath?: string | null) =>
    ipcRenderer.invoke("nxListMods", titleId, appPath),
  nxInstallModDialog: (titleId: string) =>
    ipcRenderer.invoke("nxInstallModDialog", titleId),
  nxInstallModFromPath: (titleId: string, sourcePath: string) =>
    ipcRenderer.invoke("nxInstallModFromPath", titleId, sourcePath),
  nxToggleMod: (titleId: string, folderPath: string) =>
    ipcRenderer.invoke("nxToggleMod", titleId, folderPath),
  nxDeleteMod: (titleId: string, folderPath: string) =>
    ipcRenderer.invoke("nxDeleteMod", titleId, folderPath),
  nxOpenModsFolder: (titleId: string) =>
    ipcRenderer.invoke("nxOpenModsFolder", titleId),
  nxGetGameICloudStatus: (titleId: string) =>
    ipcRenderer.invoke("nxGetGameICloudStatus", titleId),
  nxSetGameICloudSync: (
    titleId: string,
    enabled: boolean,
    coverImagePath?: string | null
  ) =>
    ipcRenderer.invoke(
      "nxSetGameICloudSync",
      titleId,
      enabled,
      coverImagePath
    ),
  nxRecoverSaves: () => ipcRenderer.invoke("nxRecoverSaves"),
  nxOpenSaveFolder: (titleId: string) =>
    ipcRenderer.invoke("nxOpenSaveFolder", titleId),
  nxCheckPrerequisites: () => ipcRenderer.invoke("nxCheckPrerequisites"),
  nxGetMissingDependenciesForPlatform: (platform: string) =>
    ipcRenderer.invoke("nxGetMissingDependenciesForPlatform", platform),
  nxInstallDependency: (dependencyId: string) =>
    ipcRenderer.invoke("nxInstallDependency", dependencyId),
  nxRepairDependency: (dependencyId: string) =>
    ipcRenderer.invoke("nxRepairDependency", dependencyId),
  nxUninstallDependency: (dependencyId: string) =>
    ipcRenderer.invoke("nxUninstallDependency", dependencyId),
  nxInstallMissingDependencies: (platform?: string) =>
    ipcRenderer.invoke("nxInstallMissingDependencies", platform),
  nxDetectProdKeys: () => ipcRenderer.invoke("nxDetectProdKeys"),
  nxSelectProdKeysDialog: () => ipcRenderer.invoke("nxSelectProdKeysDialog"),
  nxGetStorageStats: () => ipcRenderer.invoke("nxGetStorageStats"),
  nxCleanBuildCache: () => ipcRenderer.invoke("nxCleanBuildCache"),
  nxCleanArtworkCache: () => ipcRenderer.invoke("nxCleanArtworkCache"),
  nxPurgeICloudBackups: () => ipcRenderer.invoke("nxPurgeICloudBackups"),
  nxSetGlobalICloudSync: (enabled: boolean) =>
    ipcRenderer.invoke("nxSetGlobalICloudSync", enabled),
  onNxBuildProgress: (cb: (event: any) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, event: any) => cb(event);
    ipcRenderer.on("on-nx-build-progress", listener);
    return () => ipcRenderer.removeListener("on-nx-build-progress", listener);
  },
  onNxInstallerProgress: (cb: (event: any) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, event: any) => cb(event);
    ipcRenderer.on("on-nx-installer-progress", listener);
    return () =>
      ipcRenderer.removeListener("on-nx-installer-progress", listener);
  },
  onNxLog: (cb: (entry: any) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, entry: any) => cb(entry);
    ipcRenderer.on("on-nx-log", listener);
    return () => ipcRenderer.removeListener("on-nx-log", listener);
  },
  onNxLibraryUpdated: (cb: (payload: any) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: any) =>
      cb(payload);
    ipcRenderer.on("on-nx-library-updated", listener);
    return () => ipcRenderer.removeListener("on-nx-library-updated", listener);
  },
};
