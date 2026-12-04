import { ipcRenderer } from "electron";
import type { GameShop, DownloadProgress, StartGameDownloadPayload, SeedingStatus, TorrentFilesResponse, DownloadLayoutState } from "@types";
import type { Downloader } from "@shared";
import type { AxiosProgressEvent } from "axios";

export const downloads1Api = {
  startGameDownload: (payload: StartGameDownloadPayload) =>
    ipcRenderer.invoke("startGameDownload", payload),
  addGameToQueue: (payload: StartGameDownloadPayload) =>
    ipcRenderer.invoke("addGameToQueue", payload),
  cancelGameDownload: (shop: GameShop, objectId: string, options?: { deleteGogFiles?: boolean }) =>
    ipcRenderer.invoke("cancelGameDownload", shop, objectId, options),
  pauseGameDownload: (shop: GameShop, objectId: string, confirmed?: boolean) =>
    ipcRenderer.invoke("pauseGameDownload", shop, objectId, confirmed),
  getDownloadPauseWarning: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getDownloadPauseWarning", shop, objectId),
  resumeGameDownload: (
    shop: GameShop,
    objectId: string,
    strategy?: "interruptActive" | "queueIfActive"
  ) => ipcRenderer.invoke("resumeGameDownload", shop, objectId, strategy),
  startTorrentFileDownload: (
    filePath: string,
    target?: { shop?: GameShop; objectId?: string; title?: string }
  ) => ipcRenderer.invoke("startTorrentFileDownload", filePath, target),
  updateDownloadQueuePosition: (
    shop: GameShop,
    objectId: string,
    direction: "up" | "down"
  ) =>
    ipcRenderer.invoke(
      "updateDownloadQueuePosition",
      shop,
      objectId,
      direction
    ),
  setDownloadQueuePosition: (
    shop: GameShop,
    objectId: string,
    targetIndex: number
  ) =>
    ipcRenderer.invoke("setDownloadQueuePosition", shop, objectId, targetIndex),
  setPausedDownloadPosition: (
    shop: GameShop,
    objectId: string,
    targetIndex: number
  ) =>
    ipcRenderer.invoke(
      "setPausedDownloadPosition",
      shop,
      objectId,
      targetIndex
    ),
  moveDownloadPlacement: (
    shop: GameShop,
    objectId: string,
    targetArea: "hero" | "queue" | "paused",
    targetIndex?: number,
    confirmed?: boolean
  ) =>
    ipcRenderer.invoke(
      "moveDownloadPlacement",
      shop,
      objectId,
      targetArea,
      targetIndex,
      confirmed
    ),
  getDownloadLayoutState: () =>
    ipcRenderer.invoke(
      "getDownloadLayoutState"
    ) as Promise<DownloadLayoutState>,
  onDownloadProgress: (cb: (value: DownloadProgress | null) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: DownloadProgress | null
    ) => cb(value);
    ipcRenderer.on("on-download-progress", listener);
    return () => ipcRenderer.removeListener("on-download-progress", listener);
  },
  onSeedingStatus: (cb: (value: SeedingStatus[]) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      value: SeedingStatus[]
    ) => cb(value);
    ipcRenderer.on("on-seeding-status", listener);
    return () => ipcRenderer.removeListener("on-seeding-status", listener);
  },
  getTorrentFiles: (magnet: string) =>
    ipcRenderer.invoke("getTorrentFiles", magnet) as Promise<
      { ok: true; data: TorrentFilesResponse } | { ok: false; error: string }
    >,
  getDebridFiles: (magnet: string, provider: Downloader) =>
    ipcRenderer.invoke("getDebridFiles", magnet, provider) as Promise<
      { ok: true; data: TorrentFilesResponse } | { ok: false; error: string }
    >,
  authenticateRealDebrid: (apiToken: string) =>
    ipcRenderer.invoke("authenticateRealDebrid", apiToken),
  authenticatePremiumize: (apiToken: string) =>
    ipcRenderer.invoke("authenticatePremiumize", apiToken),
  authenticateAllDebrid: (apiToken: string) =>
    ipcRenderer.invoke("authenticateAllDebrid", apiToken),
  authenticateTorBox: (apiToken: string) =>
    ipcRenderer.invoke("authenticateTorBox", apiToken),
  addDownloadSource: (
    url: string,
    options?: {
      name?: string;
      kind?: "auto" | "hydra" | "switch" | "pc-port";
    }
  ) => ipcRenderer.invoke("addDownloadSource", url, options),
  toggleDownloadSourceEnabled: (downloadSourceId: string, enabled: boolean) =>
    ipcRenderer.invoke(
      "toggleDownloadSourceEnabled",
      downloadSourceId,
      enabled
    ),
  removeDownloadSource: (url: string, removeAll?: boolean) =>
    ipcRenderer.invoke("removeDownloadSource", url, removeAll),
  getDownloadSources: () => ipcRenderer.invoke("getDownloadSources"),
  exportDownloadSourcesManifest: () =>
    ipcRenderer.invoke("exportDownloadSourcesManifest") as Promise<{
      canceled: boolean;
      filePath?: string;
      count: number;
    }>,
  importDownloadSourcesManifest: () =>
    ipcRenderer.invoke("importDownloadSourcesManifest") as Promise<{
      canceled: boolean;
      importedCount: number;
      skippedCount: number;
      failedCount: number;
    }>,
  syncDownloadSources: () => ipcRenderer.invoke("syncDownloadSources"),
  getDownloadSourcesCheckBaseline: () =>
    ipcRenderer.invoke("getDownloadSourcesCheckBaseline"),
  getDownloadSourcesSinceValue: () =>
    ipcRenderer.invoke("getDownloadSourcesSinceValue"),
  downloadGameArtwork: (artworkUrl: string): Promise<string | null> =>
    ipcRenderer.invoke("downloadGameArtwork", artworkUrl),
  clearNewDownloadOptions: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("clearNewDownloadOptions", shop, objectId),
  hasDownloadFolder: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("hasDownloadFolder", shop, objectId),
  extractGameDownload: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("extractGameDownload", shop, objectId),
  onDownloadsUpdated: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-downloads-updated", listener);
    return () => ipcRenderer.removeListener("on-downloads-updated", listener);
  },
  onDownloadHalted: (cb: (gameTitle: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, gameTitle: string) =>
      cb(gameTitle);
    ipcRenderer.on("on-download-halted", listener);
    return () => ipcRenderer.removeListener("on-download-halted", listener);
  },
  onBackupDownloadProgress: (
    objectId: string,
    shop: GameShop,
    cb: (progress: AxiosProgressEvent) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: AxiosProgressEvent
    ) => cb(progress);
    ipcRenderer.on(`on-backup-download-progress-${objectId}-${shop}`, listener);
    return () =>
      ipcRenderer.removeListener(
        `on-backup-download-progress-${objectId}-${shop}`,
        listener
      );
  },
  onBackupDownloadComplete: (
    objectId: string,
    shop: GameShop,
    cb: (success: boolean) => void
  ) => {
    const listener = (_event: Electron.IpcRendererEvent, success: boolean) =>
      cb(success);
    ipcRenderer.on(`on-backup-download-complete-${objectId}-${shop}`, listener);
    return () =>
      ipcRenderer.removeListener(
        `on-backup-download-complete-${objectId}-${shop}`,
        listener
      );
  },
  getDefaultDownloadsPath: () => ipcRenderer.invoke("getDefaultDownloadsPath"),
  webDownloads: {
    list: () => ipcRenderer.invoke("webDownloads:list"),
    pause: (id: string) => ipcRenderer.invoke("webDownloads:pause", id),
    resume: (id: string) => ipcRenderer.invoke("webDownloads:resume", id),
    cancel: (id: string) => ipcRenderer.invoke("webDownloads:cancel", id),
    remove: (id: string) => ipcRenderer.invoke("webDownloads:remove", id),
    openFile: (id: string) => ipcRenderer.invoke("webDownloads:openFile", id),
    showInFolder: (id: string) =>
      ipcRenderer.invoke("webDownloads:showInFolder", id),
    onUpdated: (cb: (entries: unknown[]) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        entries: unknown[]
      ) => cb(entries);
      ipcRenderer.on("on-web-downloads-updated", listener);
      return () =>
        ipcRenderer.removeListener("on-web-downloads-updated", listener);
    },
    onStarted: (cb: (entry: unknown) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, entry: unknown) =>
        cb(entry);
      ipcRenderer.on("on-web-download-started", listener);
      return () =>
        ipcRenderer.removeListener("on-web-download-started", listener);
    },
  },
  onNewDownloadOptions: (
    cb: (gamesWithNewOptions: { gameId: string; count: number }[]) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      gamesWithNewOptions: { gameId: string; count: number }[]
    ) => cb(gamesWithNewOptions);
    ipcRenderer.on("on-new-download-options", listener);
    return () =>
      ipcRenderer.removeListener("on-new-download-options", listener);
  },
  storesGetGogDownloads: (gameId: string) =>
    ipcRenderer.invoke("storesGetGogDownloads", gameId),
  storesStartGameDownload: (payload: {
    provider: import("@types").StoreProvider;
    storeId: string;
    title: string;
    username?: string;
    password?: string;
    useQr?: boolean;
    installBaseDir?: string;
  }) => ipcRenderer.invoke("storesStartGameDownload", payload),
  storesCancelGameDownload: (payload: {
    provider: import("@types").StoreProvider;
    storeId: string;
  }) => ipcRenderer.invoke("storesCancelGameDownload", payload),
  storesSubmitDownloadInput: (payload: {
    provider: import("@types").StoreProvider;
    storeId: string;
    value: string;
  }) => ipcRenderer.invoke("storesSubmitDownloadInput", payload),
};
