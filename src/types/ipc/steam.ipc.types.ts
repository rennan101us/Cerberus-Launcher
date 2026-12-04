import type { GameShop, ProtonVersion, CreateSteamShortcutOptions, SteamSyncState, SteamSyncFinishedPayload, SteamSyncRunStatus, SteamConnectErrorCode } from "@types";

export interface SteamElectronApi {
  isSteamAppExecutable: (
      appId: string,
      executablePath: string
    ) => Promise<boolean>;
  installGameOnSteam: (steamAppId: string) => Promise<void>;
  uninstallGameOnSteam: (steamAppId: string) => Promise<void>;
  selectGameProtonPath: (
      shop: GameShop,
      objectId: string,
      protonPath: string | null
    ) => Promise<void>;
  getSteamBridgeStatus: () => Promise<{
      installed: boolean;
      patched: boolean;
      runningSilent: boolean;
      needsRepatch: boolean;
      steamAppPath: string | null;
      steamAppsDir: string | null;
      overlayShimAvailable: boolean;
      fexAvailable: boolean;
    }>;
  provisionHeadlessSteam: () => Promise<{
      installed: boolean;
      patched: boolean;
      runningSilent: boolean;
      needsRepatch: boolean;
      steamAppPath: string | null;
      steamAppsDir: string | null;
      overlayShimAvailable: boolean;
      fexAvailable: boolean;
    }>;
  getSteamPendingUpdates: () => Promise<
      Array<{
        appId: string;
        name?: string;
        stateFlags: number;
        bytesDownloaded: number;
        bytesToDownload: number;
        updateRequired: boolean;
        downloading: boolean;
        progressPercent: number;
      }>
    >;
  triggerSteamGameUpdate: (steamAppId: string) => Promise<boolean>;
  onSteamBridgeProgress: (
      cb: (progress: {
        phase: string;
        progress: number;
        message?: string;
        error?: string;
      }) => void
    ) => () => void;
  getInstalledProtonVersions: () => Promise<ProtonVersion[]>;
  getGameLaunchProtonVersion: (
      shop: GameShop,
      objectId: string
    ) => Promise<string | null>;
  createSteamShortcut: (
      shop: GameShop,
      objectId: string,
      options?: CreateSteamShortcutOptions
    ) => Promise<void>;
  deleteSteamShortcut: (shop: GameShop, objectId: string) => Promise<void>;
  checkSteamShortcut: (shop: GameShop, objectId: string) => Promise<boolean>;
  onSteamConnected: (cb: () => void) => () => void;
  onSteamConnectError: (
      cb: (code: SteamConnectErrorCode) => void
    ) => () => void;
  startSteamOAuth: (lng: string) => Promise<void>;
  disconnectSteam: (deleteImportedData: boolean) => Promise<void>;
  startSteamSync: () => Promise<SteamSyncState>;
  cancelSteamSync: () => Promise<void>;
  getSteamSyncState: () => Promise<SteamSyncState>;
  syncSteamGameOnGamePage: (steamAppId: string) => Promise<boolean>;
  reconcileSteamSyncRun: (
      latestSyncRunStatus: SteamSyncRunStatus | null
    ) => Promise<void>;
  onSteamSyncProgress: (
      cb: (state: SteamSyncState) => void
    ) => () => void;
  onSteamSyncFinished: (
      cb: (payload: SteamSyncFinishedPayload) => void
    ) => () => void;
  storesGetSteamAuthState: () => Promise<
      import("@types").SteamLoginSessionStatus
    >;
  storesStartSteamQrLogin: () => Promise<
      import("@types").SteamLoginSessionStatus
    >;
  storesStartSteamCredentialsLogin: (
      input: import("@types").SteamDepotLoginInput
    ) => Promise<import("@types").SteamLoginSessionStatus>;
  storesSubmitSteamGuardCode: (
      code: string
    ) => Promise<{ ok: boolean; error?: string }>;
  storesCancelSteamLogin: () => Promise<void>;
  storesDisconnectSteam: () => Promise<void>;
  storesSyncSteamLibrary: () => Promise<{ syncedGamesCount: number }>;
  getSteamAppReviews: (appId: string, language?: string) => Promise<any>;
  onSteamAuthState: (
      cb: (state: import("@types").SteamLoginSessionStatus) => void
    ) => () => void;
  getSteamFeeds: (
      category:
        | "featured"
        | "top_sellers"
        | "new_releases"
        | "coming_soon"
        | "concurrent_players"
        | "most_played"
        | "steam250_top"
    ) => Promise<import("@types").ShopAssets[]>;
  getSteamHeroFeed: (
      category: import("@types").SteamHeroFeedCategory
    ) => Promise<import("@types").HeroGame[]>;
  getSteamFeaturedCarousel: () => Promise<
      Array<{
        id: number;
        name: string;
        headerImage: string;
        heroImage: string;
        discounted: boolean;
        discountPercent: number;
        finalPriceFormatted: string;
      }>
    >;
  isSteamRunning: () => Promise<boolean>;
  openSteamRemotePlayGame: (steamAppId: string) => Promise<boolean>;
  validateSteamRemotePlayInvite: (value: string) => Promise<string | null>;
}
