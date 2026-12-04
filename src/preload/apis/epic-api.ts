import { ipcRenderer } from "electron";
import type { GameShop, EpicConnectionState, EpicSyncState, EpicSyncFinished, EpicOperationResult, EpicStartAuthResult, EpicGameInstallOptions, StartEpicGameDownloadPayload, StartEpicGameUpdatePayload, EpicManagedOperationResult } from "@types";

export const epicApi = {
  getExecutablePickerPath: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("getExecutablePickerPath", shop, objectId),
  getEpicConnection: () =>
    ipcRenderer.invoke("getEpicConnection") as Promise<EpicConnectionState>,
  getEpicGameInstallOptions: (epicObjectId: string, requestId?: string) =>
    ipcRenderer.invoke(
      "getEpicGameInstallOptions",
      epicObjectId,
      requestId
    ) as Promise<EpicGameInstallOptions>,
  cancelEpicGameInstallOptions: (requestId: string) =>
    ipcRenderer.invoke(
      "cancelEpicGameInstallOptions",
      requestId
    ) as Promise<void>,
  invalidateEpicGameInstallOptions: (epicObjectId: string) =>
    ipcRenderer.invoke(
      "invalidateEpicGameInstallOptions",
      epicObjectId
    ) as Promise<void>,
  startEpicGameDownload: (payload: StartEpicGameDownloadPayload) =>
    ipcRenderer.invoke(
      "startEpicGameDownload",
      payload
    ) as Promise<EpicManagedOperationResult>,
  startEpicGameUpdate: (payload: StartEpicGameUpdatePayload) =>
    ipcRenderer.invoke(
      "startEpicGameUpdate",
      payload
    ) as Promise<EpicManagedOperationResult>,
  startEpicAuth: () =>
    ipcRenderer.invoke("startEpicAuth") as Promise<EpicStartAuthResult>,
  cancelEpicAuth: (operationId: string) =>
    ipcRenderer.invoke(
      "cancelEpicAuth",
      operationId
    ) as Promise<EpicOperationResult>,
  disconnectEpic: (connectionId: string) =>
    ipcRenderer.invoke(
      "disconnectEpic",
      connectionId
    ) as Promise<EpicOperationResult>,
  onEpicConnectionChanged: (cb: (state: EpicConnectionState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: EpicConnectionState
    ) => cb(state);
    ipcRenderer.on("on-epic-connection-changed", listener);
    return () =>
      ipcRenderer.removeListener("on-epic-connection-changed", listener);
  },
  startEpicSync: (connectionId: string) =>
    ipcRenderer.invoke("startEpicSync", connectionId) as Promise<EpicSyncState>,
  getEpicSyncState: () =>
    ipcRenderer.invoke("getEpicSyncState") as Promise<EpicSyncState>,
  cancelEpicSync: (connectionId: string) =>
    ipcRenderer.invoke(
      "cancelEpicSync",
      connectionId
    ) as Promise<EpicOperationResult>,
  syncEpicGameOnGamePage: (objectId: string) =>
    ipcRenderer.invoke("syncEpicGameOnGamePage", objectId) as Promise<boolean>,
  onEpicSyncProgress: (cb: (state: EpicSyncState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: EpicSyncState
    ) => cb(state);
    ipcRenderer.on("on-epic-sync-progress", listener);
    return () => ipcRenderer.removeListener("on-epic-sync-progress", listener);
  },
  onEpicSyncFinished: (cb: (result: EpicSyncFinished) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      result: EpicSyncFinished
    ) => cb(result);
    ipcRenderer.on("on-epic-sync-finished", listener);
    return () => ipcRenderer.removeListener("on-epic-sync-finished", listener);
  },
  storesStartEpicLogin: () => ipcRenderer.invoke("storesStartEpicLogin"),
  storesDisconnectEpic: () => ipcRenderer.invoke("storesDisconnectEpic"),
  storesSyncEpicLibrary: () => ipcRenderer.invoke("storesSyncEpicLibrary"),
  getEpicFreeGames: () =>
    ipcRenderer.invoke("getEpicFreeGames") as Promise<
      import("@types").EpicFreeGame[]
    >,
  claimEpicFreeGame: (pageUrl: string, gameTitle: string) =>
    ipcRenderer.invoke("claimEpicFreeGame", pageUrl, gameTitle) as Promise<void>,
};
