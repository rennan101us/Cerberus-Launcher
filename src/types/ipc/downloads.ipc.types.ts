import type { Downloader } from "@shared";
import type { GameShop, DownloadProgress, SeedingStatus, StartGameDownloadPayload, RealDebridUser, PremiumizeUser, AllDebridUser, TorBoxUser, DownloadSource, TorrentFilesResponse, DownloadLayoutState } from "@types";
import type { AxiosProgressEvent } from "axios";

export interface DownloadsElectronApi {
  startGameDownload: (
      payload: StartGameDownloadPayload
    ) => Promise<{ ok: boolean; error?: string }>;
  addGameToQueue: (
      payload: StartGameDownloadPayload
    ) => Promise<{ ok: boolean; error?: string }>;
  cancelGameDownload: (
      shop: GameShop, objectId: string, options?: { deleteGogFiles?: boolean }
    ) => Promise<boolean>;
  pauseGameDownload: (
      shop: GameShop,
      objectId: string,
      confirmed?: boolean
    ) => Promise<boolean>;
  getDownloadPauseWarning: (
      shop: GameShop,
      objectId: string
    ) => Promise<boolean>;
  resumeGameDownload: (
      shop: GameShop,
      objectId: string,
      strategy?: "interruptActive" | "queueIfActive"
    ) => Promise<boolean>;
  startTorrentFileDownload: (
      filePath: string,
      target?: { shop?: GameShop; objectId?: string; title?: string }
    ) => Promise<{
      ok: boolean;
      error?: string;
      shop?: GameShop;
      objectId?: string;
      title?: string;
    }>;
  updateDownloadQueuePosition: (
      shop: GameShop,
      objectId: string,
      direction: "up" | "down"
    ) => Promise<boolean>;
  setDownloadQueuePosition: (
      shop: GameShop,
      objectId: string,
      targetIndex: number
    ) => Promise<boolean>;
  setPausedDownloadPosition: (
      shop: GameShop,
      objectId: string,
      targetIndex: number
    ) => Promise<boolean>;
  moveDownloadPlacement: (
      shop: GameShop,
      objectId: string,
      targetArea: "hero" | "queue" | "paused",
      targetIndex?: number,
      confirmed?: boolean
    ) => Promise<boolean>;
  getDownloadLayoutState: () => Promise<DownloadLayoutState>;
  onDownloadProgress: (
      cb: (value: DownloadProgress | null) => void
    ) => () => void;
  onSeedingStatus: (
      cb: (value: SeedingStatus[]) => void
    ) => () => void;
  getTorrentFiles: (
      magnet: string
    ) => Promise<
      { ok: true; data: TorrentFilesResponse } | { ok: false; error: string }
    >;
  getDebridFiles: (
      magnet: string,
      provider: Downloader
    ) => Promise<
      { ok: true; data: TorrentFilesResponse } | { ok: false; error: string }
    >;
  downloadGameArtwork: (artworkUrl: string) => Promise<string | null>;
  clearNewDownloadOptions: (
      shop: GameShop,
      objectId: string
    ) => Promise<void>;
  hasDownloadFolder: (shop: GameShop, objectId: string) => Promise<boolean>;
  onDownloadsUpdated: (cb: () => void) => () => void;
  authenticateRealDebrid: (apiToken: string) => Promise<RealDebridUser>;
  authenticatePremiumize: (apiToken: string) => Promise<PremiumizeUser>;
  authenticateAllDebrid: (apiToken: string) => Promise<AllDebridUser>;
  authenticateTorBox: (apiToken: string) => Promise<TorBoxUser>;
  extractGameDownload: (shop: GameShop, objectId: string) => Promise<boolean>;
  onDownloadHalted: (
      cb: (gameTitle: string) => void
    ) => () => void;
  addDownloadSource: (
      url: string,
      options?: {
        name?: string;
        kind?: "auto" | "hydra" | "switch" | "pc-port";
      }
    ) => Promise<DownloadSource>;
  toggleDownloadSourceEnabled: (
      downloadSourceId: string,
      enabled: boolean
    ) => Promise<DownloadSource | null>;
  removeDownloadSource: (
      removeAll?: boolean,
      downloadSourceId?: string
    ) => Promise<void>;
  getDownloadSources: () => Promise<DownloadSource[]>;
  exportDownloadSourcesManifest: () => Promise<{
      canceled: boolean;
      filePath?: string;
      count: number;
    }>;
  importDownloadSourcesManifest: () => Promise<{
      canceled: boolean;
      importedCount: number;
      skippedCount: number;
      failedCount: number;
    }>;
  syncDownloadSources: () => Promise<void>;
  getDownloadSourcesCheckBaseline: () => Promise<string | null>;
  getDownloadSourcesSinceValue: () => Promise<string | null>;
  onBackupDownloadComplete: (
      objectId: string,
      shop: GameShop,
      cb: (success: boolean) => void
    ) => () => void;
  onBackupDownloadProgress: (
      objectId: string,
      shop: GameShop,
      cb: (progress: AxiosProgressEvent) => void
    ) => () => void;
  webDownloads: {
      list: () => Promise<
        Array<{
          id: string;
          filename: string;
          url: string;
          savePath: string;
          receivedBytes: number;
          totalBytes: number;
          speedBytesPerSec: number;
          status:
            | "downloading"
            | "paused"
            | "completed"
            | "cancelled"
            | "interrupted";
          startedAt: number;
          completedAt: number | null;
        }>
      >;
      pause: (id: string) => Promise<void>;
      resume: (id: string) => Promise<void>;
      cancel: (id: string) => Promise<void>;
      remove: (id: string) => Promise<void>;
      openFile: (id: string) => Promise<void>;
      showInFolder: (id: string) => Promise<void>;
      onUpdated: (
        cb: (
          entries: Array<{
            id: string;
            filename: string;
            url: string;
            savePath: string;
            receivedBytes: number;
            totalBytes: number;
            speedBytesPerSec: number;
            status:
              | "downloading"
              | "paused"
              | "completed"
              | "cancelled"
              | "interrupted";
            startedAt: number;
            completedAt: number | null;
          }>
        ) => void
      ) => () => void;
      onStarted: (
        cb: (entry: {
          id: string;
          filename: string;
          url: string;
          savePath: string;
          receivedBytes: number;
          totalBytes: number;
          speedBytesPerSec: number;
          status:
            | "downloading"
            | "paused"
            | "completed"
            | "cancelled"
            | "interrupted";
          startedAt: number;
          completedAt: number | null;
        }) => void
      ) => () => void;
    };
  getDefaultDownloadsPath: () => Promise<string>;
  onNewDownloadOptions: (
      cb: (gamesWithNewOptions: { gameId: string; count: number }[]) => void
    ) => () => void;
  storesGetGogDownloads: (gameId: string) => Promise<any>;
  storesStartGameDownload: (payload: {
      provider: import("@types").StoreProvider;
      storeId: string;
      title: string;
      username?: string;
      password?: string;
      useQr?: boolean;
      installBaseDir?: string;
    }) => Promise<{ ok: boolean; error?: string }>;
  storesCancelGameDownload: (payload: {
      provider: import("@types").StoreProvider;
      storeId: string;
    }) => Promise<void>;
  storesSubmitDownloadInput: (payload: {
      provider: import("@types").StoreProvider;
      storeId: string;
      value: string;
    }) => Promise<boolean>;
  storesGetActiveDownloads: () => Promise<
      import("@types").StoreDownloadProgress[]
    >;
  onStoreDownloadProgress: (
      cb: (progress: import("@types").StoreDownloadProgress) => void
    ) => () => void;
  onCloudQueueUpdate: (
      cb: (queueState: import("@types").CloudQueueState | null) => void
    ) => () => void;
  verifyDownloadSourceAccess: (
      targetUrl: string
    ) => Promise<{ verified: boolean }>;
  downloadTtsEngine: (
      engine: "kokoro" | "piper"
    ) => Promise<{ ok: boolean; message: string }>;
}
