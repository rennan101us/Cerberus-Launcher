import type { ICloudGameSaveInfo, ICloudSaveStatus, GameShop, AppLogEntry } from "@types";

export interface LibraryGames3ElectronApi {
  getCerberusStorageRoot: () => Promise<{
      configured: boolean;
      rootPath: string | null;
      activeUserDataPath: string;
      subfolders: {
        root: string;
        database: string;
        cache: string;
        saves: string;
        stores: string;
        bloodWine: string;
        assets: string;
        downloads: string;
        logs: string;
      };
    }>;
  setCerberusStorageRoot: (
      targetPath: string,
      options?: { migrateExisting?: boolean; relaunch?: boolean }
    ) => Promise<{
      rootPath: string;
      subfolders: Record<string, string>;
      requiresRestart: boolean;
    }>;
  logsGetAll: () => Promise<AppLogEntry[]>;
  logsClear: () => Promise<boolean>;
  igdbGetStatus: () => Promise<{
      configured: boolean;
      isCustom: boolean;
      clientId: string;
      hasSecret: boolean;
    }>;
  igdbSaveCredentials: (
      clientId: string,
      clientSecret: string
    ) => Promise<{ ok: boolean; message: string; clientIdMasked: string }>;
  igdbTestConnection: () => Promise<{
      ok: boolean;
      message: string;
      clientIdMasked: string;
    }>;
  igdbClearCache: () => Promise<{ ok: boolean }>;
  icloudGetStatus: () => Promise<ICloudSaveStatus>;
  icloudGetGameSaveInfo: (
      shop: GameShop,
      objectId: string
    ) => Promise<ICloudGameSaveInfo>;
  icloudBackupGameSave: (
      shop: GameShop,
      objectId: string
    ) => Promise<{ ok: boolean; info?: ICloudGameSaveInfo; error?: string }>;
  icloudRestoreGameSave: (
      shop: GameShop,
      objectId: string
    ) => Promise<{ ok: boolean; info?: ICloudGameSaveInfo; error?: string }>;
  icloudSetAutoSync: (
      shop: GameShop,
      objectId: string,
      enabled: boolean
    ) => Promise<{ ok: boolean }>;
  getSystemUsername: () => Promise<string>;
  getGameUninstallPreview: (
      shop: GameShop,
      objectId: string
    ) => Promise<import("@types").GameUninstallPreview>;
  uninstallGame: (
      shop: GameShop,
      objectId: string,
      options: import("@types").GameUninstallOptions
    ) => Promise<import("@types").GameUninstallResult>;
  storesGetAccounts: () => Promise<import("@types").StoreAccountsState>;
  storesStartGogLogin: () => Promise<{ ok: boolean; error?: string }>;
  storesDisconnectGog: () => Promise<void>;
  storesSyncGogLibrary: () => Promise<{ syncedGamesCount: number }>;
  storesStartXboxLogin: () => Promise<{ ok: boolean; error?: string }>;
  storesSetPrimaryXboxAccount: (gamertag: string) => Promise<void>;
  storesDisconnectXbox: () => Promise<void>;
  storesSyncXboxLibrary: () => Promise<{ syncedGamesCount: number }>;
  storesStartLunaLogin: () => Promise<{ ok: boolean; error?: string }>;
  storesDisconnectLuna: () => Promise<void>;
  storesDisconnectAccount: (
      provider: import("@types").StoreProvider,
      accountId?: string
    ) => Promise<void>;
  storesRenameAccount: (
      provider: "geforce_now" | "xbox" | "luna",
      currentAccountId: string,
      newDisplayName: string
    ) => Promise<{ ok: boolean; error?: string }>;
  storesSyncLunaLibrary: () => Promise<{ syncedGamesCount: number }>;
  storesStartGeForceNowLogin: () => Promise<{ ok: boolean; error?: string }>;
  storesDisconnectGeForceNow: (accountName?: string) => Promise<void>;
  storesSyncGeForceNowLibrary: () => Promise<{ syncedGamesCount: number }>;
  storesGetGeForceNowSettings: () => Promise<
      import("@types").GeForceNowSettings
    >;
  storesGetGeForceNowAwdlStatus: () => Promise<{
      supported: boolean;
      active: boolean;
      passwordlessReady: boolean;
      interfaceUp: boolean | null;
      sudoersSnippet: string;
    }>;
  onEmbeddedCloudSessionChanged: (
      cb: (state: import("@types").EmbeddedCloudSessionState | null) => void
    ) => () => void;
  storesGetStreamQuality: () => Promise<import("@types").CloudStreamQualityProfile>;
  storesSetStreamQuality: (
      quality: import("@types").CloudStreamQualityProfile
    ) => Promise<void>;
  storesGetStreamRegion: () => Promise<import("@types").CloudStreamServerRegion>;
  storesSetStreamRegion: (
      region: import("@types").CloudStreamServerRegion
    ) => Promise<void>;
  storesCancelStream: (gameKey?: string) => Promise<void>;
  storesResolveGogDownlink: (downlink: string) => Promise<string | null>;
  storesGetOwnedGames: (
      provider?: import("@types").StoreProvider
    ) => Promise<import("@types").StoreLibraryGame[]>;
  getDodiFeed: () => Promise<import("@types").ShopAssets[]>;
  getSkidrowTrending: (
      period: "weekly" | "monthly" | "quarterly" | "yearly" | "alltime"
    ) => Promise<import("@types").ShopAssets[]>;
  searchSkidrowCodex: (
      query: string
    ) => Promise<Array<{ title: string; postUrl: string }>>;
  connectAnkerGames: () => Promise<{
      connected: boolean;
      hasCloudflareClearance: boolean;
    }>;
  disconnectAnkerGames: () => Promise<void>;
  getGameFixStatus: (
      shop: GameShop,
      objectId: string
    ) => Promise<import("@types").GameFixStatus>;
  applyCuratedGameFix: (
      shop: GameShop,
      objectId: string,
      fixId?: string
    ) => Promise<import("@types").ApplyFixResult>;
  applyCustomZipGameFix: (
      shop: GameShop,
      objectId: string,
      zipPath: string
    ) => Promise<import("@types").ApplyFixResult>;
  rollbackGameFix: (
      shop: GameShop,
      objectId: string
    ) => Promise<{ success: boolean; message: string }>;
  sendRemotePlayInvite: (
      params: import("@types").SendRemotePlayInviteParams
    ) => Promise<import("@types").SendRemotePlayInviteResult>;
  stopAgentRequest: (id: string) => Promise<boolean>;
  getPrepareGameTask: (id: string) => Promise<import("@types").PrepareGameTaskView | undefined>;
  listPrepareGameTasks: () => Promise<import("@types").PrepareGameTaskView[]>;
  actOnPrepareGameTask: (
      action: import("@types").PrepareGameTaskAction
    ) => Promise<import("@types").PrepareGameTaskView>;
  getAgentConfig: () => Promise<import("@types").CerberusAgentConfig>;
  ensureMicPermission: () => Promise<boolean>;
  sendAgentMessage: (
      payload: import("@types").CerberusSendMessagePayload
    ) => Promise<import("@types").CerberusAgentMessage>;
  synthesizeSpeech: (
      text: string,
      options?: {
        language?: "pt-BR" | "en-GB";
        persona?: import("@types").CerberusVoicePersona;
        engine?: "gemini" | "edge" | "kokoro" | "piper";
        pitch?: number;
        rate?: number;
      }
    ) => Promise<string>;
  synthesizeAgentSpeech: (
      text: string,
      options?: {
        language?: "pt-BR" | "en-GB";
        persona?: import("@types").CerberusVoicePersona;
        engine?: "gemini" | "edge" | "kokoro" | "piper";
        pitch?: number;
        rate?: number;
      }
    ) => Promise<string>;
  checkTtsEngines: () => Promise<{ kokoro: boolean; piper: boolean }>;
  deleteTtsEngine: (
      engine: "kokoro" | "piper"
    ) => Promise<{ ok: boolean; message: string }>;
  executeAgentAction: (
      action: string,
      payload?: any
    ) => Promise<{ ok: boolean; message?: string }>;
  getAgentSession?: () => Promise<import("@types").CerberusSessionSnapshot>;
  captureActiveGameScreen?: (gameTitle?: string) => Promise<string | null>;
  triggerAgentWakeShortcut?: () => Promise<void>;
  onAgentWakeShortcut: (callback: () => void) => () => void;
  onAgentSoundwaveClosed?: (callback: () => void) => () => void;
  onAgentProactiveSpeech?: (
      callback: (payload: { text: string; id?: string }) => void
    ) => () => void;
  modsSearch: (
      shop: GameShop,
      objectId: string,
      gameTitle: string
    ) => Promise<import("@types").GameModsSearchResult>;
  modsInstall: (
      shop: GameShop,
      objectId: string,
      mod: import("@types").GameModItem
    ) => Promise<import("@types").GameModActionResult>;
  modsUninstall: (
      shop: GameShop,
      objectId: string,
      modId: string
    ) => Promise<import("@types").GameModActionResult>;
}
