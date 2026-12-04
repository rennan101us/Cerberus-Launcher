import { ipcRenderer } from "electron";
import type { GameShop, GameLauncherStatusPayload, EpicLinuxCompatibility } from "@types";

export const libraryGames3Api = {
  hydraApi: {
    get: (
      url: string,
      options?: {
        params?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
        ifModifiedSince?: Date;
        timeout?: number;
      }
    ) =>
      ipcRenderer.invoke("hydraApiCall", {
        method: "get",
        url,
        params: options?.params,
        options: {
          needsAuth: options?.needsAuth,
          needsSubscription: options?.needsSubscription,
          ifModifiedSince: options?.ifModifiedSince,
          timeout: options?.timeout,
        },
      }),
    getResponse: <T = unknown>(
      url: string,
      options?: {
        params?: unknown;
        needsAuth?: boolean;
        acceptedStatuses?: number[];
      }
    ) =>
      ipcRenderer.invoke("hydraApiCall", {
        method: "getResponse",
        url,
        params: options?.params,
        options: {
          needsAuth: options?.needsAuth,
          acceptedStatuses: options?.acceptedStatuses,
        },
      }) as Promise<{ status: number; data: T }>,
    post: (
      url: string,
      options?: {
        data?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
      }
    ) =>
      ipcRenderer.invoke("hydraApiCall", {
        method: "post",
        url,
        data: options?.data,
        options: {
          needsAuth: options?.needsAuth,
          needsSubscription: options?.needsSubscription,
        },
      }),
    postResponse: <T = unknown>(
      url: string,
      options?: {
        data?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
        acceptedStatuses?: number[];
      }
    ) =>
      ipcRenderer.invoke("hydraApiCall", {
        method: "postResponse",
        url,
        data: options?.data,
        options: {
          needsAuth: options?.needsAuth,
          needsSubscription: options?.needsSubscription,
          acceptedStatuses: options?.acceptedStatuses,
        },
      }) as Promise<{ status: number; data: T }>,
    put: (
      url: string,
      options?: {
        data?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
      }
    ) =>
      ipcRenderer.invoke("hydraApiCall", {
        method: "put",
        url,
        data: options?.data,
        options: {
          needsAuth: options?.needsAuth,
          needsSubscription: options?.needsSubscription,
        },
      }),
    patch: (
      url: string,
      options?: {
        data?: unknown;
        needsAuth?: boolean;
        needsSubscription?: boolean;
      }
    ) =>
      ipcRenderer.invoke("hydraApiCall", {
        method: "patch",
        url,
        data: options?.data,
        options: {
          needsAuth: options?.needsAuth,
          needsSubscription: options?.needsSubscription,
        },
      }),
    delete: (
      url: string,
      options?: {
        needsAuth?: boolean;
        needsSubscription?: boolean;
      }
    ) =>
      ipcRenderer.invoke("hydraApiCall", {
        method: "delete",
        url,
        options: {
          needsAuth: options?.needsAuth,
          needsSubscription: options?.needsSubscription,
        },
      }),
  },
  canInstallCommonRedist: () => ipcRenderer.invoke("canInstallCommonRedist"),
  installCommonRedist: () => ipcRenderer.invoke("installCommonRedist"),
  installHydraDeckyPlugin: () => ipcRenderer.invoke("installHydraDeckyPlugin"),
  getHydraDeckyPluginInfo: () => ipcRenderer.invoke("getHydraDeckyPluginInfo"),
  platform: process.platform,
  isWayland:
    process.platform === "linux" &&
    (process.env.XDG_SESSION_TYPE?.toLowerCase() === "wayland" ||
      Boolean(process.env.WAYLAND_DISPLAY)),
  onCommonRedistProgress: (
    cb: (value: { log: string; complete: boolean }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: { log: string; complete: boolean }
    ) => cb(value);
    ipcRenderer.on("common-redist-progress", listener);
    return () => ipcRenderer.removeListener("common-redist-progress", listener);
  },
  onPreflightProgress: (
    cb: (value: { status: string; detail: string | null }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: { status: string; detail: string | null }
    ) => cb(value);
    ipcRenderer.on("preflight-progress", listener);
    return () => ipcRenderer.removeListener("preflight-progress", listener);
  },
  onGameLauncherStatus: (cb: (value: GameLauncherStatusPayload) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: GameLauncherStatusPayload
    ) => cb(value);
    ipcRenderer.on("game-launcher-status", listener);
    return () => ipcRenderer.removeListener("game-launcher-status", listener);
  },
  getGameLauncherStatuses: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getGameLauncherStatuses", shop, objectId),
  resetCommonRedistPreflight: () =>
    ipcRenderer.invoke("resetCommonRedistPreflight"),
  getMe: () => ipcRenderer.invoke("getMe"),
  onCloudGiftResolved: (cb: (giftId: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, giftId: string) =>
      cb(giftId);
    ipcRenderer.on("on-cloud-gift-resolved", listener);
    return () => ipcRenderer.removeListener("on-cloud-gift-resolved", listener);
  },
  getGameLinuxCompatibility: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke(
      "getGameLinuxCompatibility",
      shop,
      objectId
    ) as Promise<EpicLinuxCompatibility | null>,
  signOut: () => ipcRenderer.invoke("signOut"),
  onSignIn: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-signin", listener);
    return () => ipcRenderer.removeListener("on-signin", listener);
  },
  onSignOut: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-signout", listener);
    return () => ipcRenderer.removeListener("on-signout", listener);
  },
  onShowToast: (
    cb: (toast: {
      title: string;
      message?: string;
      type: "success" | "error" | "warning";
      duration?: number;
    }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      toast: Parameters<typeof cb>[0]
    ) => cb(toast);
    ipcRenderer.on("on-show-toast", listener);
    return () => ipcRenderer.removeListener("on-show-toast", listener);
  },
  onNavigate: (cb: (path: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, path: string) =>
      cb(path);
    ipcRenderer.on("on-navigate", listener);
    return () => ipcRenderer.removeListener("on-navigate", listener);
  },
  leveldb: {
    get: (
      key: string,
      sublevelName?: string | null,
      valueEncoding?: "json" | "utf8"
    ) => ipcRenderer.invoke("leveldbGet", key, sublevelName, valueEncoding),
    put: (
      key: string,
      value: unknown,
      sublevelName?: string | null,
      valueEncoding?: "json" | "utf8"
    ) =>
      ipcRenderer.invoke("leveldbPut", key, value, sublevelName, valueEncoding),
    del: (key: string, sublevelName?: string | null) =>
      ipcRenderer.invoke("leveldbDel", key, sublevelName),
    clear: (sublevelName: string) =>
      ipcRenderer.invoke("leveldbClear", sublevelName),
    values: (sublevelName: string) =>
      ipcRenderer.invoke("leveldbValues", sublevelName),
    iterator: (sublevelName: string) =>
      ipcRenderer.invoke("leveldbIterator", sublevelName),
  },
  pauseGameTransfer: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("pauseGameTransfer", shop, objectId),
  resumeGameTransfer: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("resumeGameTransfer", shop, objectId),
  cancelGameTransfer: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("cancelGameTransfer", shop, objectId),
};
