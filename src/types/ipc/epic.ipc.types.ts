import type { GameShop, EpicConnectionState, EpicSyncState, EpicSyncFinished, EpicOperationResult, EpicStartAuthResult, EpicGameInstallOptions, StartEpicGameDownloadPayload, StartEpicGameUpdatePayload, EpicManagedOperationResult } from "@types";

export interface EpicElectronApi {
  getExecutablePickerPath: (
      shop: GameShop,
      objectId: string
    ) => Promise<string | null>;
  startEpicSync: (connectionId: string) => Promise<EpicSyncState>;
  getEpicSyncState: () => Promise<EpicSyncState>;
  cancelEpicSync: (connectionId: string) => Promise<EpicOperationResult>;
  syncEpicGameOnGamePage: (objectId: string) => Promise<boolean>;
  onEpicSyncProgress: (cb: (state: EpicSyncState) => void) => () => void;
  onEpicSyncFinished: (cb: (result: EpicSyncFinished) => void) => () => void;
  getEpicConnection: () => Promise<EpicConnectionState>;
  getEpicGameInstallOptions: (
      epicObjectId: string,
      requestId?: string
    ) => Promise<EpicGameInstallOptions>;
  cancelEpicGameInstallOptions?: (requestId: string) => Promise<void>;
  invalidateEpicGameInstallOptions?: (epicObjectId: string) => Promise<void>;
  startEpicGameDownload: (
      payload: StartEpicGameDownloadPayload
    ) => Promise<EpicManagedOperationResult>;
  startEpicGameUpdate?: (
      payload: StartEpicGameUpdatePayload
    ) => Promise<EpicManagedOperationResult>;
  startEpicAuth: () => Promise<EpicStartAuthResult>;
  cancelEpicAuth: (operationId: string) => Promise<EpicOperationResult>;
  disconnectEpic: (connectionId: string) => Promise<EpicOperationResult>;
  onEpicConnectionChanged: (
      cb: (state: EpicConnectionState) => void
    ) => () => void;
  storesStartEpicLogin: () => Promise<{ ok: boolean; error?: string }>;
  storesDisconnectEpic: () => Promise<void>;
  storesSyncEpicLibrary: () => Promise<{ syncedGamesCount: number }>;
  getEpicFreeGames: () => Promise<import("@types").EpicFreeGame[]>;
  claimEpicFreeGame: (pageUrl: string, gameTitle: string) => Promise<void>;
}
