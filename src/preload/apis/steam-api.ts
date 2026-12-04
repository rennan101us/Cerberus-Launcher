import { ipcRenderer } from "electron";
import type { GameShop, CreateSteamShortcutOptions, ProtonVersion, SteamSyncState, SteamSyncFinishedPayload, SteamSyncRunStatus, SteamConnectErrorCode } from "@types";

export const steamApi = {
  isSteamAppExecutable: (appId: string, executablePath: string) =>
    ipcRenderer.invoke("isSteamAppExecutable", appId, executablePath),
  installGameOnSteam: (steamAppId: string) =>
    ipcRenderer.invoke("installGameOnSteam", steamAppId),
  uninstallGameOnSteam: (steamAppId: string) =>
    ipcRenderer.invoke("uninstallGameOnSteam", steamAppId),
  selectGameProtonPath: (
    shop: GameShop,
    objectId: string,
    protonPath: string | null
  ) => ipcRenderer.invoke("selectGameProtonPath", shop, objectId, protonPath),
  getSteamBridgeStatus: () =>
    ipcRenderer.invoke("getSteamBridgeStatus"),
  provisionHeadlessSteam: () =>
    ipcRenderer.invoke("provisionHeadlessSteam"),
  getSteamPendingUpdates: () =>
    ipcRenderer.invoke("getSteamPendingUpdates"),
  triggerSteamGameUpdate: (steamAppId: string) =>
    ipcRenderer.invoke("triggerSteamGameUpdate", steamAppId),
  onSteamBridgeProgress: (
    cb: (progress: {
      phase: string;
      progress: number;
      message?: string;
      error?: string;
    }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: {
        phase: string;
        progress: number;
        message?: string;
        error?: string;
      }
    ) => cb(progress);
    ipcRenderer.on("on-steam-bridge-progress", listener);
    return () => {
      ipcRenderer.removeListener("on-steam-bridge-progress", listener);
    };
  },
  getInstalledProtonVersions: () =>
    ipcRenderer.invoke("getInstalledProtonVersions") as Promise<
      ProtonVersion[]
    >,
  getGameLaunchProtonVersion: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getGameLaunchProtonVersion", shop, objectId),
  createSteamShortcut: (
    shop: GameShop,
    objectId: string,
    options?: CreateSteamShortcutOptions
  ) => ipcRenderer.invoke("createSteamShortcut", shop, objectId, options),
  deleteSteamShortcut: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("deleteSteamShortcut", shop, objectId),
  checkSteamShortcut: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("checkSteamShortcut", shop, objectId),
  startSteamOAuth: (lng: string) => ipcRenderer.invoke("startSteamOAuth", lng),
  disconnectSteam: (deleteImportedData: boolean) =>
    ipcRenderer.invoke("disconnectSteam", deleteImportedData),
  startSteamSync: () => ipcRenderer.invoke("startSteamSync"),
  cancelSteamSync: () => ipcRenderer.invoke("cancelSteamSync"),
  getSteamSyncState: () => ipcRenderer.invoke("getSteamSyncState"),
  syncSteamGameOnGamePage: (steamAppId: string) =>
    ipcRenderer.invoke("syncSteamGameOnGamePage", steamAppId),
  reconcileSteamSyncRun: (latestSyncRunStatus: SteamSyncRunStatus | null) =>
    ipcRenderer.invoke("reconcileSteamSyncRun", latestSyncRunStatus),
  onSteamSyncProgress: (cb: (state: SteamSyncState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: SteamSyncState
    ) => cb(state);
    ipcRenderer.on("on-steam-sync-progress", listener);
    return () => ipcRenderer.removeListener("on-steam-sync-progress", listener);
  },
  onSteamSyncFinished: (cb: (payload: SteamSyncFinishedPayload) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: SteamSyncFinishedPayload
    ) => cb(payload);
    ipcRenderer.on("on-steam-sync-finished", listener);
    return () => ipcRenderer.removeListener("on-steam-sync-finished", listener);
  },
  onSteamConnected: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-steam-connected", listener);
    return () => ipcRenderer.removeListener("on-steam-connected", listener);
  },
  onSteamConnectError: (cb: (code: SteamConnectErrorCode) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      code: SteamConnectErrorCode
    ) => cb(code);
    ipcRenderer.on("on-steam-connect-error", listener);
    return () => ipcRenderer.removeListener("on-steam-connect-error", listener);
  },
  storesGetSteamAuthState: () => ipcRenderer.invoke("storesGetSteamAuthState"),
  storesStartSteamQrLogin: () => ipcRenderer.invoke("storesStartSteamQrLogin"),
  storesStartSteamCredentialsLogin: (
    input: import("@types").SteamDepotLoginInput
  ) => ipcRenderer.invoke("storesStartSteamCredentialsLogin", input),
  storesSubmitSteamGuardCode: (code: string) =>
    ipcRenderer.invoke("storesSubmitSteamGuardCode", code),
  storesCancelSteamLogin: () => ipcRenderer.invoke("storesCancelSteamLogin"),
  storesDisconnectSteam: () => ipcRenderer.invoke("storesDisconnectSteam"),
  storesSyncSteamLibrary: () => ipcRenderer.invoke("storesSyncSteamLibrary"),
  getSteamAppReviews: (appId: string, language?: string) =>
    ipcRenderer.invoke("getSteamAppReviews", appId, language),
  onSteamAuthState: (
    cb: (state: import("@types").SteamLoginSessionStatus) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: import("@types").SteamLoginSessionStatus
    ) => cb(state);
    ipcRenderer.on("on-steam-auth-state", listener);
    return () => ipcRenderer.removeListener("on-steam-auth-state", listener);
  },
  getSteamFeeds: (
    category:
      | "featured"
      | "top_sellers"
      | "new_releases"
      | "coming_soon"
      | "concurrent_players"
      | "most_played"
      | "steam250_top"
  ) =>
    ipcRenderer.invoke("getSteamFeeds", category) as Promise<
      import("@types").ShopAssets[]
    >,
  getSteamHeroFeed: (category: import("@types").SteamHeroFeedCategory) =>
    ipcRenderer.invoke("getSteamHeroFeed", category) as Promise<
      import("@types").HeroGame[]
    >,
  getSteamFeaturedCarousel: () =>
    ipcRenderer.invoke("getSteamFeaturedCarousel") as Promise<
      Array<{
        id: number;
        name: string;
        headerImage: string;
        heroImage: string;
        discounted: boolean;
        discountPercent: number;
        finalPriceFormatted: string;
      }>
    >,
};
