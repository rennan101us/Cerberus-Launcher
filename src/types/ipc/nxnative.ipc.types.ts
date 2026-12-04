import type { Game, DownloadSource, AppLogEntry, NxBuildEstimate, NxBuildJobEvent, NxCloudAvailableGame, NxCompatibleGame, NxDependencyStatus, NxGameModItem, NxGamePreset, NxGameRuntimeConfig, NxInstallerProgressEvent, NxIosDevice, NxMetalToolchainInfo, NxPortBuildOptions, NxPortedGame, NxProdKeysInfo, NxReposStatus, NxResolvedPaths, NxRomGame, NxSigningTeam, NxStorageStats, NxSystemHardwareInfo, NxTargetPlatform } from "@types";

import type { SwitchGeneration } from "@types";

export interface NxnativeElectronApi {
  nxGetRepoStatus: (fetchRemote?: boolean) => Promise<NxReposStatus>;
  nxCloneRepo: (
      destinationPath?: string
    ) => Promise<{ ok: boolean; path: string; message: string }>;
  nxSyncUpstreamNxnative: () => Promise<{ ok: boolean; message: string }>;
  nxSyncUpstreamNx2Android: () => Promise<{ ok: boolean; message: string }>;
  nxGetResolvedPaths: () => Promise<NxResolvedPaths>;
  nxApplyCacheRootPreset: (
      mode: "app-adjacent" | "custom",
      customRoot?: string,
      includeOutput?: boolean
    ) => Promise<NxResolvedPaths>;
  nxCheckAndroidProfileSupport: (
      titleId: string
    ) => Promise<{ supported: boolean; profileName?: string }>;
  nxMigrateAppSupportFolder: (
      sourceDir: string,
      targetDir: string
    ) => Promise<{ ok: boolean; error?: string }>;
  nxGetSystemHardwareInfo: () => Promise<NxSystemHardwareInfo>;
  nxRevealInFinder: (targetPath: string) => Promise<void>;
  nxGetCompatibleGames: (forceRefresh?: boolean) => Promise<{
      games: NxCompatibleGame[];
      isOnline: boolean;
      updatedAt: number;
    }>;
  nxRefreshCompatibleGames: () => Promise<{
      games: NxCompatibleGame[];
      isOnline: boolean;
      updatedAt: number;
    }>;
  nxSyncSwitchSources: () => Promise<{
      sources: DownloadSource[];
      totalMatches: number;
    }>;
  nxResolveGameStreams: (titleId: string) => Promise<NxCloudAvailableGame[]>;
  nxResolveLiveGameStreams: (
      titleId: string,
      title: string,
      generation: SwitchGeneration
    ) => Promise<NxCloudAvailableGame[]>;
  nxStartSwitchGameDownload: (params: {
      titleId?: string | null;
      title: string;
      generation: SwitchGeneration;
      streamUrl?: string;
      directUri?: string;
    }) => Promise<{
      ok: boolean;
      fallbackBrowser?: boolean;
      url?: string;
      error?: string;
      downloader?: number;
      gameKey?: string;
    }>;
  nxOpenExternalUrl: (url: string) => Promise<void>;
  nxScanLibraryAndRoms: () => Promise<{
      roms: NxRomGame[];
      ported: NxPortedGame[];
      syncedCount: number;
    }>;
  nxGetRomDetailsForGame: (
      shop: "switch1" | "switch2",
      objectId: string
    ) => Promise<{ rom: NxRomGame | null; game: Game | null }>;
  nxSelectRomForGameDialog: (
      shop: "switch1" | "switch2",
      objectId: string
    ) => Promise<{ rom: NxRomGame | null; game: Game | null } | null>;
  nxGetHubStatus: () => Promise<import("@types").NxHubStatus>;
  nxDeployToIosHub: (params: {
      titleId: string;
      gameTitle: string;
      gameDirectory?: string | null;
      deviceId: string;
      teamId?: string | null;
    }) => Promise<{ ok: boolean; outputPath?: string; error?: string }>;
  nxOpenXcodeAccounts: () => Promise<{ ok: boolean }>;
  nxGetBuildEstimate: (params: {
      titleId?: string | null;
      gameName: string;
      totalSizeBytes: number;
      gameDirectory: string;
      isSwitch2: boolean;
    }) => Promise<NxBuildEstimate>;
  nxGetMetalToolchainInfo: () => Promise<NxMetalToolchainInfo>;
  nxListIosDevicesAndTeams: (force?: boolean) => Promise<{
      devices: NxIosDevice[];
      teams: NxSigningTeam[];
    }>;
  nxStartPortBuild: (
      options: NxPortBuildOptions
    ) => Promise<{ ok: boolean; jobId?: string; error?: string }>;
  nxCancelPortBuild: () => Promise<boolean>;
  nxGetActiveBuildJob: () => Promise<NxBuildJobEvent | null>;
  nxGetGameRuntimeConfig: (
      shop: "switch1" | "switch2",
      objectId: string
    ) => Promise<NxGameRuntimeConfig>;
  nxSaveGameRuntimeConfig: (
      shop: "switch1" | "switch2",
      objectId: string,
      config: NxGameRuntimeConfig
    ) => Promise<NxGameRuntimeConfig>;
  nxGetGameLanguages: (
      appPath: string
    ) => Promise<{ supported: string[]; defaultLanguage: string }>;
  nxLaunchSwitchGame: (
      shop: "switch1" | "switch2",
      objectId: string
    ) => Promise<{ ok: boolean; error?: string }>;
  nxListPresets: (
      titleId: string,
      gameTitle?: string
    ) => Promise<NxGamePreset[]>;
  nxSavePreset: (
      titleId: string,
      name: string,
      config: NxGameRuntimeConfig,
      gameTitle?: string
    ) => Promise<NxGamePreset>;
  nxDeletePreset: (titleId: string, presetName: string) => Promise<boolean>;
  nxExportPresetDialog: (
      preset: NxGamePreset,
      gameTitle?: string
    ) => Promise<string | null>;
  nxImportPresetDialog: (
      titleId: string,
      gameTitle?: string
    ) => Promise<NxGamePreset | null>;
  nxListMods: (
      titleId: string,
      appPath?: string | null
    ) => Promise<NxGameModItem[]>;
  nxInstallModDialog: (titleId: string) => Promise<NxGameModItem[] | null>;
  nxInstallModFromPath: (
      titleId: string,
      sourcePath: string
    ) => Promise<NxGameModItem[] | null>;
  nxToggleMod: (
      titleId: string,
      folderPath: string
    ) => Promise<NxGameModItem[]>;
  nxDeleteMod: (
      titleId: string,
      folderPath: string
    ) => Promise<NxGameModItem[]>;
  nxOpenModsFolder: (titleId: string) => Promise<void>;
  nxGetGameICloudStatus: (
      titleId: string
    ) => Promise<{ available: boolean; enabled: boolean }>;
  nxSetGameICloudSync: (
      titleId: string,
      enabled: boolean,
      coverImagePath?: string | null
    ) => Promise<{ ok: boolean; enabled: boolean; error?: string }>;
  nxRecoverSaves: () => Promise<{
      recoveredCount: number;
      recoveredGames: string[];
    }>;
  nxOpenSaveFolder: (titleId: string) => Promise<void>;
  nxCheckPrerequisites: () => Promise<NxDependencyStatus[]>;
  nxGetMissingDependenciesForPlatform: (
      platform: NxTargetPlatform
    ) => Promise<NxDependencyStatus[]>;
  nxInstallDependency: (
      dependencyId: string
    ) => Promise<{ ok: boolean; error?: string }>;
  nxRepairDependency: (
      dependencyId: string
    ) => Promise<{ ok: boolean; error?: string }>;
  nxUninstallDependency: (
      dependencyId: string
    ) => Promise<{ ok: boolean; error?: string }>;
  nxInstallMissingDependencies: (
      platform?: NxTargetPlatform
    ) => Promise<{ ok: boolean; error?: string }>;
  nxDetectProdKeys: () => Promise<NxProdKeysInfo>;
  nxSelectProdKeysDialog: () => Promise<NxProdKeysInfo | null>;
  nxGetStorageStats: () => Promise<NxStorageStats>;
  nxCleanBuildCache: () => Promise<number>;
  nxCleanArtworkCache: () => Promise<number>;
  nxPurgeICloudBackups: () => Promise<number>;
  nxSetGlobalICloudSync: (enabled: boolean) => Promise<boolean>;
  onNxBuildProgress: (
      cb: (event: NxBuildJobEvent) => void
    ) => () => void;
  onNxInstallerProgress: (
      cb: (event: NxInstallerProgressEvent) => void
    ) => () => void;
  onNxLog: (cb: (entry: AppLogEntry) => void) => () => void;
  onNxLibraryUpdated: (
      cb: (payload: { romsCount: number; portedCount: number }) => void
    ) => () => void;
}
