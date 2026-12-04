import type { GameShop, GameInstallerOpenResult, Steam250Game, GameStats, LibraryGame, GameRunning, ShortcutLocation, ShopAssets, Game, EmulatorConfig, EmulatorSystem, GameAssetsOptions, EpicLaunchOptions } from "@types";

export interface LibraryGames1ElectronApi {
  pauseGameSeed: (shop: GameShop, objectId: string) => Promise<void>;
  resumeGameSeed: (shop: GameShop, objectId: string) => Promise<void>;
  saveGlobalTrackers: (
      manual: string[],
      url: string | null,
      appendManual: boolean,
      appendUrl: boolean
    ) => Promise<void>;
  onHardDelete: (cb: () => void) => () => void;
  getRandomGame: () => Promise<Steam250Game>;
  getGameStats: (objectId: string, shop: GameShop) => Promise<GameStats>;
  getGameAssets: (
      objectId: string,
      shop: GameShop,
      options?: GameAssetsOptions
    ) => Promise<ShopAssets | null>;
  toggleAutomaticCloudSync: (
      shop: GameShop,
      objectId: string,
      automaticCloudSync: boolean
    ) => Promise<void>;
  setGameHydraPlaytimeEnabled: (
      shop: GameShop,
      objectId: string,
      enabled: boolean
    ) => Promise<void>;
  toggleGameMangohud: (
      shop: GameShop,
      objectId: string,
      autoRunMangohud: boolean
    ) => Promise<void>;
  toggleGameGamemode: (
      shop: GameShop,
      objectId: string,
      autoRunGamemode: boolean
    ) => Promise<void>;
  isGamemodeAvailable: () => Promise<boolean>;
  isMangohudAvailable: () => Promise<boolean>;
  addGameToLibrary: (
      shop: GameShop,
      objectId: string,
      title: string,
      platform?: string | null
    ) => Promise<void>;
  addCustomGameToLibrary: (
      title: string,
      executablePath: string,
      iconUrl?: string,
      logoImageUrl?: string,
      libraryHeroImageUrl?: string
    ) => Promise<Game>;
  copyCustomGameAsset: (
      sourcePath: string,
      assetType: "icon" | "logo" | "hero" | "grid"
    ) => Promise<string>;
  cleanupUnusedAssets: () => Promise<{
      deletedCount: number;
      errors: string[];
    }>;
  getCoverPoster: (url: string) => Promise<string | null>;
  createGameShortcut: (
      shop: GameShop,
      objectId: string,
      location: ShortcutLocation
    ) => Promise<boolean>;
  addGameToFavorites: (shop: GameShop, objectId: string) => Promise<void>;
  addGameToBacklog: (shop: GameShop, objectId: string) => Promise<void>;
  assignGameToCollection: (
      shop: GameShop,
      objectId: string,
      collectionIds: string[]
    ) => Promise<void>;
  setCollectionGameOrder: (
      collectionId: string,
      games: { shop: GameShop; objectId: string }[]
    ) => Promise<void>;
  toggleGamePin: (
      shop: GameShop,
      objectId: string,
      pinned: boolean
    ) => Promise<void>;
  resetRW: () => Promise<{ success: boolean; message: string }>;
  cerberusPurgeUnifiedDataDir: () => Promise<{
      success: boolean;
      path?: string;
      error?: string;
    }>;
  getLibrary: (includeConcealed?: boolean) => Promise<LibraryGame[]>;
  getHiddenLibrary: () => Promise<LibraryGame[]>;
  setGameVisibility: (
      shop: GameShop,
      objectId: string,
      field: "isHiddenFromOthers" | "isConcealed",
      value: boolean
    ) => Promise<{ isHiddenFromOthers: boolean; isConcealed: boolean }>;
  refreshLibraryAssets: () => Promise<void>;
  getLibraryCollections: () => Promise<import("@types").GameCollection[]>;
  hasHydraSession: () => Promise<boolean>;
  getRemoteLibrarySyncState: () => Promise<boolean>;
  openGameInstaller: (
      shop: GameShop,
      objectId: string
    ) => Promise<GameInstallerOpenResult>;
  hasGameInstaller: (shop: GameShop, objectId: string) => Promise<boolean>;
  openGame: (
      shop: GameShop,
      objectId: string,
      executablePath: string,
      launchOptions?: string | null,
      epicLaunchOptions?: EpicLaunchOptions
    ) => Promise<void>;
  openClassicsGame: (
      shop: GameShop,
      objectId: string,
      discPath?: string,
      force?: boolean
    ) => Promise<void>;
  closeGame: (shop: GameShop, objectId: string) => Promise<boolean>;
  removeGame: (shop: GameShop, objectId: string) => Promise<void>;
  hasSourceArchive: (shop: GameShop, objectId: string) => Promise<boolean>;
  recheckInstalledExecutable: (
      shop: GameShop,
      objectId: string
    ) => Promise<boolean>;
  getGameByObjectId: (
      shop: GameShop,
      objectId: string
    ) => Promise<LibraryGame | null>;
  getGameReviewPlaytime: (
      shop: GameShop,
      objectId: string
    ) => Promise<number>;
  getGamesRunning: () => Promise<
      Pick<
        GameRunning,
        "id" | "sessionDurationInMillis" | "recompilationSlug"
      >[]
    >;
  onGamesRunning: (
      cb: (
        gamesRunning: Pick<
          GameRunning,
          "id" | "sessionDurationInMillis" | "recompilationSlug"
        >[]
      ) => void
    ) => () => void;
  onGameSessionSynced: (cb: () => void) => () => void;
  onGamePlaytimeSynced: (cb: () => void) => () => void;
  onLibraryBatchComplete: (cb: () => void) => () => void;
  onRemoteLibrarySyncStateChange: (
      cb: (syncing: boolean) => void
    ) => () => void;
  onClassicsImportStatus: (
      cb: (importing: boolean) => void
    ) => () => void;
  getClassicsImportStatus: () => Promise<boolean>;
  getActiveClassicsImport: () => Promise<{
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
    } | null>;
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
    ) => () => void;
  changeGamePlayTime: (
      shop: GameShop,
      objectId: string,
      playtimeInSeconds: number
    ) => Promise<void>;
  resetGamePlayTime: (shop: GameShop, objectId: string) => Promise<void>;
  getRpcs3ConfigRootStatus: () => Promise<
      import("@types").Rpcs3ConfigRootStatus
    >;
  setRpcs3ConfigRoot: (root: string) => Promise<EmulatorConfig>;
  getRpcs3DefaultSources: () => Promise<{
      gamesDir: string | null;
      gamesYmlPath: string | null;
      gamesYmlEntries: { titleId: string; path: string }[];
    }>;
  autoLaunch: (autoLaunchProps: {
      enabled: boolean;
      minimized: boolean;
    }) => Promise<void>;
}
