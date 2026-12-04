import { ipcRenderer } from "electron";
import type {
  GameShop,
  ShortcutLocation,
  EmulatorSystem,
  GameAssetsOptions,
  EpicLaunchOptions,
} from "@types";

export const libraryGames1Api = {
  saveGlobalTrackers: (
    manual: string[],
    url: string | null,
    appendManual: boolean,
    appendUrl: boolean
  ) =>
    ipcRenderer.invoke(
      "saveGlobalTrackers",
      manual,
      url,
      appendManual,
      appendUrl
    ) as Promise<void>,
  pauseGameSeed: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("pauseGameSeed", shop, objectId),
  resumeGameSeed: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("resumeGameSeed", shop, objectId),
  onHardDelete: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-hard-delete", listener);
    return () => ipcRenderer.removeListener("on-hard-delete", listener);
  },
  getRandomGame: () => ipcRenderer.invoke("getRandomGame"),
  getGameStats: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke("getGameStats", objectId, shop),
  getGameAssets: (
    objectId: string,
    shop: GameShop,
    options?: GameAssetsOptions
  ) => ipcRenderer.invoke("getGameAssets", objectId, shop, options),
  getRpcs3ConfigRootStatus: () =>
    ipcRenderer.invoke("getRpcs3ConfigRootStatus"),
  setRpcs3ConfigRoot: (root: string) =>
    ipcRenderer.invoke("setRpcs3ConfigRoot", root),
  getRpcs3DefaultSources: () => ipcRenderer.invoke("getRpcs3DefaultSources"),
  onClassicsImportProgress: (
    cb: (
      payload:
        | {
            type: "progress";
            requestId: string;
            system: EmulatorSystem;
            phase: "scanning" | "matching";
            processed: number;
            total: number;
            percent: number;
            currentFile: string | null;
            status: "matched" | "wrong_platform" | "unmatched" | null;
            discovered: number;
            matched: number;
            sizeBytes: number;
          }
        | {
            type: "done" | "cancelled";
            requestId: string;
            system: EmulatorSystem;
            unsupportedPackages: number;
            fileCount: number;
            sizeBytes: number;
            matched: number;
            unmatched: number;
            unmatchedFiles: {
              name: string;
              reason: "wrong_platform" | "unmatched" | "unsupported_package";
            }[];
          }
        | {
            type: "error";
            requestId: string;
            system: EmulatorSystem;
            message: string;
          }
    ) => void
  ) => {
    const channel = "on-classics-import-progress";
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) =>
      cb(payload as Parameters<typeof cb>[0]);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  autoLaunch: (autoLaunchProps: { enabled: boolean; minimized: boolean }) =>
    ipcRenderer.invoke("autoLaunch", autoLaunchProps),
  exportFeedProvider: () =>
    ipcRenderer.invoke("exportFeedProvider") as Promise<{
      canceled: boolean;
      filePath?: string;
    }>,
  importFeedProvider: () =>
    ipcRenderer.invoke("importFeedProvider") as Promise<{
      canceled: boolean;
      fileName?: string;
      providerCount: number;
    }>,
  getExternalProviderStatus: () =>
    ipcRenderer.invoke("getExternalProviderStatus") as Promise<{
      hasProvider: boolean;
      hasManifest: boolean;
      providerFiles: string[];
      capabilities: string[];
    }>,
  importExternalProviderFiles: (filePaths?: string[]) =>
    ipcRenderer.invoke("importExternalProviderFiles", filePaths) as Promise<{
      canceled: boolean;
      importedProviders: string[];
      importedSourcesCount: number;
      status: {
        hasProvider: boolean;
        hasManifest: boolean;
        providerFiles: string[];
        capabilities: string[];
      };
    }>,
  toggleAutomaticCloudSync: (
    shop: GameShop,
    objectId: string,
    automaticCloudSync: boolean
  ) =>
    ipcRenderer.invoke(
      "toggleAutomaticCloudSync",
      shop,
      objectId,
      automaticCloudSync
    ),
  setGameHydraPlaytimeEnabled: (
    shop: GameShop,
    objectId: string,
    enabled: boolean
  ) =>
    ipcRenderer.invoke("setGameHydraPlaytimeEnabled", shop, objectId, enabled),
  toggleGameMangohud: (
    shop: GameShop,
    objectId: string,
    autoRunMangohud: boolean
  ) =>
    ipcRenderer.invoke("toggleGameMangohud", shop, objectId, autoRunMangohud),
  toggleGameGamemode: (
    shop: GameShop,
    objectId: string,
    autoRunGamemode: boolean
  ) =>
    ipcRenderer.invoke("toggleGameGamemode", shop, objectId, autoRunGamemode),
  isGamemodeAvailable: () => ipcRenderer.invoke("isGamemodeAvailable"),
  isMangohudAvailable: () => ipcRenderer.invoke("isMangohudAvailable"),
  addGameToLibrary: (
    shop: GameShop,
    objectId: string,
    title: string,
    platform?: string | null
  ) => ipcRenderer.invoke("addGameToLibrary", shop, objectId, title, platform),
  addCustomGameToLibrary: (
    title: string,
    executablePath: string,
    iconUrl?: string,
    logoImageUrl?: string,
    libraryHeroImageUrl?: string
  ) =>
    ipcRenderer.invoke(
      "addCustomGameToLibrary",
      title,
      executablePath,
      iconUrl,
      logoImageUrl,
      libraryHeroImageUrl
    ),
  copyCustomGameAsset: (
    sourcePath: string,
    assetType: "icon" | "logo" | "hero" | "grid"
  ) => ipcRenderer.invoke("copyCustomGameAsset", sourcePath, assetType),
  saveTempFile: (fileName: string, fileData: Uint8Array) =>
    ipcRenderer.invoke("saveTempFile", fileName, fileData),
  deleteTempFile: (filePath: string) =>
    ipcRenderer.invoke("deleteTempFile", filePath),
  cleanupUnusedAssets: () => ipcRenderer.invoke("cleanupUnusedAssets"),
  getCoverPoster: (url: string): Promise<string | null> =>
    ipcRenderer.invoke("getCoverPoster", url),
  createGameShortcut: (
    shop: GameShop,
    objectId: string,
    location: ShortcutLocation
  ) => ipcRenderer.invoke("createGameShortcut", shop, objectId, location),
  addGameToFavorites: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("addGameToFavorites", shop, objectId),
  addGameToBacklog: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("addGameToBacklog", shop, objectId),
  assignGameToCollection: (
    shop: GameShop,
    objectId: string,
    collectionIds: string[]
  ) =>
    ipcRenderer.invoke("assignGameToCollection", shop, objectId, collectionIds),
  setCollectionGameOrder: (
    collectionId: string,
    games: { shop: GameShop; objectId: string }[]
  ) => ipcRenderer.invoke("setCollectionGameOrder", collectionId, games),
  setGameVisibility: (
    shop: GameShop,
    objectId: string,
    field: "isHiddenFromOthers" | "isConcealed",
    value: boolean
  ): Promise<{ isHiddenFromOthers: boolean; isConcealed: boolean }> =>
    ipcRenderer.invoke("setGameVisibility", shop, objectId, field, value),
  toggleGamePin: (shop: GameShop, objectId: string, pinned: boolean) =>
    ipcRenderer.invoke("toggleGamePin", shop, objectId, pinned),
  resetRW: () =>
    ipcRenderer.invoke("resetRW") as Promise<{
      success: boolean;
      message: string;
    }>,
  cerberusPurgeUnifiedDataDir: () =>
    ipcRenderer.invoke("cerberusPurgeUnifiedDataDir") as Promise<{
      success: boolean;
      path?: string;
      error?: string;
    }>,
  getLibrary: (includeConcealed = false) =>
    ipcRenderer.invoke("getLibrary", includeConcealed),
  getHiddenLibrary: () => ipcRenderer.invoke("getHiddenLibrary"),
  refreshLibraryAssets: () => ipcRenderer.invoke("refreshLibraryAssets"),
  getLibraryCollections: () => ipcRenderer.invoke("getLibraryCollections"),
  hasHydraSession: () => ipcRenderer.invoke("hasHydraSession"),
  getRemoteLibrarySyncState: () =>
    ipcRenderer.invoke("getRemoteLibrarySyncState"),
  getClassicsImportStatus: (): Promise<boolean> =>
    ipcRenderer.invoke("getClassicsImportStatus"),
  getActiveClassicsImport: (): Promise<{
    requestId: string;
    system: EmulatorSystem;
    phase: "scanning" | "matching" | "done";
    processed: number;
    total: number;
    percent: number;
    currentFile: string | null;
    status: "matched" | "wrong_platform" | "unmatched" | null;
    discovered: number;
    matched: number;
    sizeBytes: number;
  } | null> => ipcRenderer.invoke("getActiveClassicsImport"),
  openGameInstaller: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("openGameInstaller", shop, objectId),
  hasGameInstaller: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("hasGameInstaller", shop, objectId),
  openGame: (
    shop: GameShop,
    objectId: string,
    executablePath: string,
    launchOptions?: string | null,
    epicLaunchOptions?: EpicLaunchOptions
  ) =>
    ipcRenderer.invoke(
      "openGame",
      shop,
      objectId,
      executablePath,
      launchOptions,
      epicLaunchOptions
    ),
};
