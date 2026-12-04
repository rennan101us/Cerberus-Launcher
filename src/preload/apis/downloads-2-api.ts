import { ipcRenderer } from "electron";

export const downloads2Api = {
  storesGetActiveDownloads: () =>
    ipcRenderer.invoke("storesGetActiveDownloads"),
  onStoreDownloadProgress: (
    cb: (progress: import("@types").StoreDownloadProgress) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: import("@types").StoreDownloadProgress
    ) => cb(progress);
    ipcRenderer.on("on-store-download-progress", listener);
    return () =>
      ipcRenderer.removeListener("on-store-download-progress", listener);
  },
  onCloudQueueUpdate: (
    cb: (queueState: import("@types").CloudQueueState | null) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: import("@types").CloudQueueState | null
    ) => cb(payload);
    ipcRenderer.on("on-cloud-queue-update", listener);
    return () => ipcRenderer.removeListener("on-cloud-queue-update", listener);
  },
  verifyDownloadSourceAccess: (targetUrl: string) =>
    ipcRenderer.invoke("verifyDownloadSourceAccess", targetUrl) as Promise<{
      verified: boolean;
    }>,
};
