import { ipcRenderer } from "electron";
import type { GameShop } from "@types";

export const libraryGames4Api = {
  on: (channel: string, listener: (...args: any[]) => void) => {
    ipcRenderer.on(channel, listener);
  },
  off: (channel: string, listener: (...args: any[]) => void) => {
    ipcRenderer.off(channel, listener);
  },
  getAvailableDrives: () => ipcRenderer.invoke("getAvailableDrives"),
  transferGameFiles: (shop: GameShop, objectId: string, destParent: string) =>
    ipcRenderer.invoke("transferGameFiles", shop, objectId, destParent),
  getCerberusStorageRoot: () => ipcRenderer.invoke("getCerberusStorageRoot"),
  setCerberusStorageRoot: (
    targetPath: string,
    options?: { migrateExisting?: boolean; relaunch?: boolean }
  ) => ipcRenderer.invoke("setCerberusStorageRoot", targetPath, options),
  logsGetAll: () => ipcRenderer.invoke("logsGetAll"),
  logsClear: () => ipcRenderer.invoke("logsClear"),
  igdbGetStatus: () => ipcRenderer.invoke("igdbGetStatus"),
  igdbSaveCredentials: (clientId: string, clientSecret: string) =>
    ipcRenderer.invoke("igdbSaveCredentials", clientId, clientSecret),
  igdbTestConnection: () => ipcRenderer.invoke("igdbTestConnection"),
  igdbClearCache: () => ipcRenderer.invoke("igdbClearCache"),
  icloudGetStatus: () => ipcRenderer.invoke("icloudGetStatus"),
  icloudGetGameSaveInfo: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("icloudGetGameSaveInfo", shop, objectId),
  modsSearch: (shop: GameShop, objectId: string, gameTitle: string) =>
    ipcRenderer.invoke("modsSearch", shop, objectId, gameTitle),
  modsInstall: (
    shop: GameShop,
    objectId: string,
    mod: import("@types").GameModItem
  ) => ipcRenderer.invoke("modsInstall", shop, objectId, mod),
  modsUninstall: (shop: GameShop, objectId: string, modId: string) =>
    ipcRenderer.invoke("modsUninstall", shop, objectId, modId),
  icloudBackupGameSave: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("icloudBackupGameSave", shop, objectId),
  icloudRestoreGameSave: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("icloudRestoreGameSave", shop, objectId),
  icloudSetAutoSync: (shop: GameShop, objectId: string, enabled: boolean) =>
    ipcRenderer.invoke("icloudSetAutoSync", shop, objectId, enabled),
  getSystemUsername: () =>
    ipcRenderer.invoke("getSystemUsername") as Promise<string>,
  getGameUninstallPreview: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getGameUninstallPreview", shop, objectId),
  uninstallGame: (
    shop: GameShop,
    objectId: string,
    options: import("@types").GameUninstallOptions
  ) => ipcRenderer.invoke("uninstallGame", shop, objectId, options),
  storesGetAccounts: () => ipcRenderer.invoke("storesGetAccounts"),
  storesStartGogLogin: () => ipcRenderer.invoke("storesStartGogLogin"),
  storesDisconnectGog: () => ipcRenderer.invoke("storesDisconnectGog"),
  storesSyncGogLibrary: () => ipcRenderer.invoke("storesSyncGogLibrary"),
  storesStartXboxLogin: () => ipcRenderer.invoke("storesStartXboxLogin"),
  storesSetPrimaryXboxAccount: (gamertag: string) =>
    ipcRenderer.invoke("storesSetPrimaryXboxAccount", gamertag),
  storesDisconnectXbox: () => ipcRenderer.invoke("storesDisconnectXbox"),
  storesSyncXboxLibrary: () => ipcRenderer.invoke("storesSyncXboxLibrary"),
  storesStartLunaLogin: () => ipcRenderer.invoke("storesStartLunaLogin"),
  storesDisconnectLuna: () => ipcRenderer.invoke("storesDisconnectLuna"),
  storesDisconnectAccount: (
    provider: import("@types").StoreProvider,
    accountId?: string
  ) => ipcRenderer.invoke("storesDisconnectAccount", provider, accountId),
  storesRenameAccount: (
    provider: "geforce_now" | "xbox" | "luna",
    currentAccountId: string,
    newDisplayName: string
  ) =>
    ipcRenderer.invoke(
      "storesRenameAccount",
      provider,
      currentAccountId,
      newDisplayName
    ),
  storesSyncLunaLibrary: () => ipcRenderer.invoke("storesSyncLunaLibrary"),
  storesStartGeForceNowLogin: () =>
    ipcRenderer.invoke("storesStartGeForceNowLogin"),
  storesDisconnectGeForceNow: (accountName?: string) =>
    ipcRenderer.invoke("storesDisconnectGeForceNow", accountName),
  storesSyncGeForceNowLibrary: () =>
    ipcRenderer.invoke("storesSyncGeForceNowLibrary"),
  storesGetGeForceNowSettings: () =>
    ipcRenderer.invoke("storesGetGeForceNowSettings"),
  storesGetGeForceNowAwdlStatus: () =>
    ipcRenderer.invoke("storesGetGeForceNowAwdlStatus"),
  onEmbeddedCloudSessionChanged: (
    cb: (state: import("@types").EmbeddedCloudSessionState | null) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: import("@types").EmbeddedCloudSessionState | null
    ) => cb(state);
    ipcRenderer.on("on-embedded-cloud-session-changed", listener);
    return () => {
      ipcRenderer.removeListener("on-embedded-cloud-session-changed", listener);
    };
  },
  storesGetStreamQuality: () => ipcRenderer.invoke("storesGetStreamQuality"),
  storesSetStreamQuality: (quality: import("@types").CloudStreamQualityProfile) =>
    ipcRenderer.invoke("storesSetStreamQuality", quality),
  storesGetStreamRegion: () => ipcRenderer.invoke("storesGetStreamRegion"),
  storesSetStreamRegion: (region: import("@types").CloudStreamServerRegion) =>
    ipcRenderer.invoke("storesSetStreamRegion", region),
  storesCancelStream: (gameKey?: string) =>
    ipcRenderer.invoke("storesCancelStream", gameKey),
  storesResolveGogDownlink: (downlink: string) =>
    ipcRenderer.invoke("storesResolveGogDownlink", downlink),
  storesGetOwnedGames: (provider?: import("@types").StoreProvider) =>
    ipcRenderer.invoke("storesGetOwnedGames", provider),
  getDodiFeed: () =>
    ipcRenderer.invoke("getDodiFeed") as Promise<import("@types").ShopAssets[]>,
  getSkidrowTrending: (
    period: "weekly" | "monthly" | "quarterly" | "yearly" | "alltime"
  ) =>
    ipcRenderer.invoke("getSkidrowTrending", period) as Promise<
      import("@types").ShopAssets[]
    >,
  searchSkidrowCodex: (query: string) =>
    ipcRenderer.invoke("searchSkidrowCodex", query) as Promise<
      Array<{ title: string; postUrl: string }>
    >,
  connectAnkerGames: () =>
    ipcRenderer.invoke("connectAnkerGames") as Promise<{
      connected: boolean;
      hasCloudflareClearance: boolean;
    }>,
  disconnectAnkerGames: () =>
    ipcRenderer.invoke("disconnectAnkerGames") as Promise<void>,
};
