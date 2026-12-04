import { ipcRenderer } from "electron";
import { runningGamesListeners, notifyRunningGames, bumpRunningGamesRevision } from "./preload-helpers";
import type { RunningGames } from "./preload-helpers";
import type { GameShop, OpenCheckoutOptions, ExtractionFailure } from "@types";

export const libraryGames2Api = {
  openClassicsGame: (
    shop: GameShop,
    objectId: string,
    discPath?: string,
    force?: boolean
  ) => ipcRenderer.invoke("openClassicsGame", shop, objectId, discPath, force),
  closeGame: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("closeGame", shop, objectId),
  removeGame: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("removeGame", shop, objectId),
  recheckInstalledExecutable: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("recheckInstalledExecutable", shop, objectId),
  hasSourceArchive: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("hasSourceArchive", shop, objectId),
  getGameByObjectId: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getGameByObjectId", shop, objectId),
  getGameReviewPlaytime: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getGameReviewPlaytime", shop, objectId),
  changeGamePlayTime: (shop: GameShop, objectId: string, playtime: number) =>
    ipcRenderer.invoke("changeGamePlayTime", shop, objectId, playtime),
  resetGamePlayTime: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("resetGamePlayTime", shop, objectId),
  scanInstalledGames: (
    additionalDirectories?: string[],
    includeDefaultDirectories?: boolean,
    addGamesToLibrary?: boolean,
    requestId?: string
  ) =>
    ipcRenderer.invoke(
      "scanInstalledGames",
      additionalDirectories,
      includeDefaultDirectories,
      addGamesToLibrary,
      requestId
    ),
  cancelScanInstalledGames: (requestId: string) =>
    ipcRenderer.invoke("cancelScanInstalledGames", requestId),
  addScannedGames: (picks: { objectId: string; executablePath: string }[]) =>
    ipcRenderer.invoke("addScannedGames", picks),
  getGamesRunning: () => ipcRenderer.invoke("getGamesRunning"),
  onGamesRunning: (cb: (games: RunningGames) => void) => {
    if (runningGamesListeners.size === 0) {
      ipcRenderer.on("on-games-running", notifyRunningGames);
    }
    const listener = (games: RunningGames) => cb(games);
    runningGamesListeners.add(listener);
    return () => {
      if (!runningGamesListeners.delete(listener) || runningGamesListeners.size > 0) {
        return;
      }
      bumpRunningGamesRevision();
      ipcRenderer.removeListener("on-games-running", notifyRunningGames);
    };
  },
  onGameSessionSynced: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-game-session-synced", listener);
    return () => ipcRenderer.removeListener("on-game-session-synced", listener);
  },
  onGamePlaytimeSynced: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-game-playtime-synced", listener);
    return () =>
      ipcRenderer.removeListener("on-game-playtime-synced", listener);
  },
  onLibraryBatchComplete: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-library-batch-complete", listener);
    return () =>
      ipcRenderer.removeListener("on-library-batch-complete", listener);
  },
  onRemoteLibrarySyncStateChange: (cb: (syncing: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, syncing: boolean) =>
      cb(syncing);
    ipcRenderer.on("on-remote-library-sync-state", listener);
    return () =>
      ipcRenderer.removeListener("on-remote-library-sync-state", listener);
  },
  onClassicsImportStatus: (cb: (importing: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, importing: boolean) =>
      cb(importing);
    ipcRenderer.on("on-classics-import-status", listener);
    return () =>
      ipcRenderer.removeListener("on-classics-import-status", listener);
  },
  onGameInstallerClosed: (
    cb: (shop: GameShop, objectId: string, executableFound: boolean) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      shop: GameShop,
      objectId: string,
      executableFound: boolean
    ) => cb(shop, objectId, executableFound);
    ipcRenderer.on("on-game-installer-closed", listener);
    return () =>
      ipcRenderer.removeListener("on-game-installer-closed", listener);
  },
  onInstallerProgress: (
    cb: (payload: {
      shop: GameShop;
      objectId: string;
      progress: number | null;
    }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { shop: GameShop; objectId: string; progress: number | null }
    ) => cb(payload);
    ipcRenderer.on("on-installer-progress", listener);
    return () => ipcRenderer.removeListener("on-installer-progress", listener);
  },
  onExtractionComplete: (cb: (shop: GameShop, objectId: string) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      shop: GameShop,
      objectId: string
    ) => cb(shop, objectId);
    ipcRenderer.on("on-extraction-complete", listener);
    return () => ipcRenderer.removeListener("on-extraction-complete", listener);
  },
  onExtractionProgress: (
    cb: (shop: GameShop, objectId: string, progress: number) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      shop: GameShop,
      objectId: string,
      progress: number
    ) => cb(shop, objectId, progress);
    ipcRenderer.on("on-extraction-progress", listener);
    return () => ipcRenderer.removeListener("on-extraction-progress", listener);
  },
  onExtractionFailed: (
    cb: (
      shop: GameShop,
      objectId: string,
      failure: ExtractionFailure | null
    ) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      shop: GameShop,
      objectId: string,
      failure: ExtractionFailure | null
    ) => cb(shop, objectId, failure);
    ipcRenderer.on("on-extraction-failed", listener);
    return () => ipcRenderer.removeListener("on-extraction-failed", listener);
  },
  onGameExecutableNotFound: (
    cb: (shop: GameShop, objectId: string) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      shop: GameShop,
      objectId: string
    ) => cb(shop, objectId);
    ipcRenderer.on("on-game-executable-not-found", listener);
    return () =>
      ipcRenderer.removeListener("on-game-executable-not-found", listener);
  },
  deleteArchive: (filePath: string) =>
    ipcRenderer.invoke("deleteArchive", filePath),
  getDiskFreeSpace: (path: string) =>
    ipcRenderer.invoke("getDiskFreeSpace", path),
  getNetworkInterfaces: () => ipcRenderer.invoke("getNetworkInterfaces"),
  uploadSaveGame: (
    objectId: string,
    shop: GameShop,
    downloadOptionTitle: string | null
  ) =>
    ipcRenderer.invoke("uploadSaveGame", objectId, shop, downloadOptionTitle),
  getGameBackupPreview: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke("getGameBackupPreview", objectId, shop),
  onUploadComplete: (objectId: string, shop: GameShop, cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on(`on-upload-complete-${objectId}-${shop}`, listener);
    return () =>
      ipcRenderer.removeListener(
        `on-upload-complete-${objectId}-${shop}`,
        listener
      );
  },
  ping: () => ipcRenderer.invoke("ping"),
  getVersion: () => ipcRenderer.invoke("getVersion"),
  getAppSessionId: () => ipcRenderer.invoke("getAppSessionId"),
  isStaging: () => ipcRenderer.invoke("isStaging"),
  isPortableVersion: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
  openExternal: (src: string, options?: { forceExternal?: boolean }) =>
    ipcRenderer.invoke("openExternal", src, options),
  openCheckout: (options?: OpenCheckoutOptions) =>
    ipcRenderer.invoke("openCheckout", options),
  notifyCloudGiftResolved: (giftId: string) =>
    ipcRenderer.invoke("notifyCloudGiftResolved", giftId),
  getCloudIframeUrl: () => ipcRenderer.invoke("getCloudIframeUrl"),
  getImageDataUrl: (imageUrl: string) =>
    ipcRenderer.invoke("getImageDataUrl", imageUrl),
  getFileIcon: (filePath: string) =>
    ipcRenderer.invoke("getFileIcon", filePath),
  getProcessedImage: (
    imageUrl: string | null,
    options: { width: number; height: number; preserveAnimation?: boolean }
  ) => ipcRenderer.invoke("getProcessedImage", imageUrl, options),
};
