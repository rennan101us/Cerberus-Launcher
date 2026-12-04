import type {
  GameShop,
  OpenCheckoutOptions,
  UserDetails,
  LudusaviBackup,
  DiskUsage,
  NetworkInterface,
  GameLauncherStatusPayload,
  ExtractionFailure,
  EpicLinuxCompatibility,
} from "@types";
import type { DriveInfo } from "../../renderer/src/declaration";

export interface LibraryGames2ElectronApi {
  scanInstalledGames: (
    additionalDirectories?: string[],
    includeDefaultDirectories?: boolean,
    addGamesToLibrary?: boolean,
    requestId?: string
  ) => Promise<{
    linkedGames: {
      title: string;
      executablePath: string;
      iconUrl: string | null;
    }[];
    addedGames: {
      title: string;
      executablePath: string;
      iconUrl: string | null;
    }[];
    ambiguousMatches: {
      executablePath: string;
      choices: { objectId: string; title: string; iconUrl: string | null }[];
    }[];
    total: number;
  }>;
  cancelScanInstalledGames: (requestId: string) => Promise<void>;
  addScannedGames: (
    picks: { objectId: string; executablePath: string }[]
  ) => Promise<
    {
      title: string;
      executablePath: string;
      iconUrl: string | null;
    }[]
  >;
  onGameInstallerClosed: (
    cb: (shop: GameShop, objectId: string, executableFound: boolean) => void
  ) => () => void;
  onInstallerProgress: (
    cb: (payload: {
      shop: GameShop;
      objectId: string;
      progress: number | null;
    }) => void
  ) => () => void;
  onExtractionComplete: (
    cb: (shop: GameShop, objectId: string) => void
  ) => () => void;
  onExtractionProgress: (
    cb: (shop: GameShop, objectId: string, progress: number) => void
  ) => () => void;
  onExtractionFailed: (
    cb: (
      shop: GameShop,
      objectId: string,
      failure: ExtractionFailure | null
    ) => void
  ) => () => void;
  onGameExecutableNotFound: (
    cb: (shop: GameShop, objectId: string) => void
  ) => () => void;
  deleteArchive: (filePath: string) => Promise<boolean>;
  exportFeedProvider: () => Promise<{
    canceled: boolean;
    filePath?: string;
  }>;
  importFeedProvider: () => Promise<{
    canceled: boolean;
    fileName?: string;
    providerCount: number;
  }>;
  getExternalProviderStatus: () => Promise<{
    hasProvider: boolean;
    hasManifest: boolean;
    providerFiles: string[];
    capabilities: string[];
  }>;
  importExternalProviderFiles: (filePaths?: string[]) => Promise<{
    canceled: boolean;
    importedProviders: string[];
    importedSourcesCount: number;
    status: {
      hasProvider: boolean;
      hasManifest: boolean;
      providerFiles: string[];
      capabilities: string[];
    };
  }>;
  getDiskFreeSpace: (path: string) => Promise<DiskUsage | null>;
  getNetworkInterfaces: () => Promise<NetworkInterface[]>;
  uploadSaveGame: (
    objectId: string,
    shop: GameShop,
    downloadOptionTitle: string | null
  ) => Promise<void>;
  getGameBackupPreview: (
    objectId: string,
    shop: GameShop
  ) => Promise<LudusaviBackup | null>;
  onUploadComplete: (
    objectId: string,
    shop: GameShop,
    cb: () => void
  ) => () => void;
  openExternal: (
    src: string,
    options?: { forceExternal?: boolean }
  ) => Promise<void>;
  openCheckout: (options?: OpenCheckoutOptions) => Promise<void>;
  getCloudIframeUrl: () => Promise<string>;
  getVersion: () => Promise<string>;
  getAppSessionId: () => Promise<string>;
  isStaging: () => Promise<boolean>;
  ping: () => string;
  isPortableVersion: boolean;
  readDirectory: (path: string) => Promise<FileExplorerEntry[]>;
  listDrives: () => Promise<string[]>;
  getImageDataUrl: (imageUrl: string) => Promise<string | null>;
  getFileIcon: (filePath: string) => Promise<string | null>;
  getProcessedImage: (
    imageUrl: string | null,
    options: { width: number; height: number; preserveAnimation?: boolean }
  ) => Promise<string | null>;
  hydraApi: {
    get: <T = unknown>(
      url: string,
      options?: {
        params?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
        ifModifiedSince?: Date;
        timeout?: number;
      }
    ) => Promise<T>;
    getResponse: <T = unknown>(
      url: string,
      options?: {
        params?: unknown;
        needsAuth?: boolean;
        acceptedStatuses?: number[];
      }
    ) => Promise<{ status: number; data: T }>;
    post: <T = unknown>(
      url: string,
      options?: {
        data?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
      }
    ) => Promise<T>;
    postResponse: <T = unknown>(
      url: string,
      options?: {
        data?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
        acceptedStatuses?: number[];
      }
    ) => Promise<{ status: number; data: T }>;
    put: <T = unknown>(
      url: string,
      options?: {
        data?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
      }
    ) => Promise<T>;
    patch: <T = unknown>(
      url: string,
      options?: {
        data?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
      }
    ) => Promise<T>;
    delete: <T = unknown>(
      url: string,
      options?: {
        needsAuth?: boolean;
        needsSubscription?: boolean;
      }
    ) => Promise<T>;
  };
  canInstallCommonRedist: () => Promise<boolean>;
  installCommonRedist: () => Promise<void>;
  installHydraDeckyPlugin: () => Promise<{
    success: boolean;
    path: string;
    currentVersion: string | null;
    expectedVersion: string;
    error?: string;
  }>;
  getHydraDeckyPluginInfo: () => Promise<{
    installed: boolean;
    version: string | null;
    path: string;
    outdated: boolean;
    expectedVersion: string | null;
  }>;
  onCommonRedistProgress: (
    cb: (value: { log: string; complete: boolean }) => void
  ) => () => void;
  onPreflightProgress: (
    cb: (value: { status: string; detail: string | null }) => void
  ) => () => void;
  onGameLauncherStatus: (
    cb: (value: GameLauncherStatusPayload) => void
  ) => () => void;
  getGameLauncherStatuses: (
    shop: GameShop,
    objectId: string
  ) => Promise<GameLauncherStatusPayload[]>;
  resetCommonRedistPreflight: () => Promise<void>;
  saveTempFile: (fileName: string, fileData: Uint8Array) => Promise<string>;
  deleteTempFile: (filePath: string) => Promise<void>;
  platform: NodeJS.Platform;
  isWayland: boolean;
  signOut: () => Promise<void>;
  onSignIn: (cb: () => void) => () => void;
  onSignOut: (cb: () => void) => () => void;
  getGameLinuxCompatibility?: (
    shop: GameShop,
    objectId: string
  ) => Promise<EpicLinuxCompatibility | null>;
  getMe: () => Promise<UserDetails | null>;
  onCloudGiftResolved: (cb: (giftId: string) => void) => () => void;
  notifyCloudGiftResolved: (giftId: string) => Promise<void>;
  onShowToast: (cb: (toast: MainWindowToast) => void) => () => void;
  onNavigate: (cb: (path: string) => void) => () => void;
  leveldb: {
    get: (
      key: string,
      sublevelName?: string | null,
      valueEncoding?: "json" | "utf8"
    ) => Promise<unknown>;
    put: (
      key: string,
      value: unknown,
      sublevelName?: string | null,
      valueEncoding?: "json" | "utf8"
    ) => Promise<void>;
    del: (key: string, sublevelName?: string | null) => Promise<void>;
    clear: (sublevelName: string) => Promise<void>;
    values: (sublevelName: string) => Promise<unknown[]>;
    iterator: (sublevelName: string) => Promise<[string, unknown][]>;
  };
  getAvailableDrives: () => Promise<DriveInfo[]>;
  transferGameFiles: (
    shop: GameShop,
    objectId: string,
    destParent: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    needed?: number;
    available?: number;
    newExePath?: string;
  }>;
  cancelGameTransfer: (shop: GameShop, objectId: string) => Promise<void>;
  on: (channel: string, listener: (...args) => void) => void;
  off: (channel: string, listener: (...args) => void) => void;
}
