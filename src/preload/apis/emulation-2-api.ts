import { ipcRenderer } from "electron";
import type { GameShop, EmulatorSystem, Ps2MemcardScanInput, Ps2MemcardScanProgress, Ps2MemoryCardSaveRecord, Ps2ExportResult, EmulationBackupProgress, EmulationCloudSave, EmulationSaveMetadata, EmulationSavePlatform, MemcardFormatState, MemcardRestoreResult, MemcardRestoreTarget } from "@types";

export const emulation2Api = {
  rescanRetroArch: (language?: string) =>
    ipcRenderer.invoke("rescanRetroArch", language),
  listRetroArchRoms: () => ipcRenderer.invoke("listRetroArchRoms"),
  getActiveRetroArchImport: () =>
    ipcRenderer.invoke("getActiveRetroArchImport"),
  previewRetroArchRomFolder: (folderPath: string, scanSubfolders: boolean) =>
    ipcRenderer.invoke("previewRetroArchRomFolder", folderPath, scanSubfolders),
  checkRetroArchExecutable: () =>
    ipcRenderer.invoke("checkRetroArchExecutable"),
  removeRetroArch: (options?: { removeGames?: boolean }) =>
    ipcRenderer.invoke("removeRetroArch", options),
  addRetroArchRomFolder: (folderPath: string, scanSubfolders: boolean) =>
    ipcRenderer.invoke("addRetroArchRomFolder", folderPath, scanSubfolders),
  changeRetroArchRomFolder: (folderId: string, newPath: string) =>
    ipcRenderer.invoke("changeRetroArchRomFolder", folderId, newPath),
  removeRetroArchRomFolder: (folderId: string) =>
    ipcRenderer.invoke("removeRetroArchRomFolder", folderId),
  toggleRetroArchSubfolders: (folderId: string, scanSubfolders: boolean) =>
    ipcRenderer.invoke("toggleRetroArchSubfolders", folderId, scanSubfolders),
  onRetroArchImportProgress: (
    cb: (
      payload:
        | {
            type: "progress";
            requestId: string;
            phase: "scanning" | "matching";
            processed: number;
            total: number;
            percent: number;
            currentFile: string | null;
            status: "matched" | "unmatched" | null;
            discovered: number;
            matched: number;
            sizeBytes: number;
          }
        | {
            type: "done" | "cancelled";
            requestId: string;
            fileCount: number;
            sizeBytes: number;
            matched: number;
            unmatched: number;
            unmatchedFiles: { name: string; reason: "unmatched" }[];
          }
        | {
            type: "error";
            requestId: string;
            message: string;
          }
    ) => void
  ) => {
    const channel = "on-retroarch-import-progress";
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) =>
      cb(payload as Parameters<typeof cb>[0]);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  onRetroArchImportStatus: (cb: (importing: boolean) => void) => {
    const channel = "on-retroarch-import-status";
    const listener = (_event: Electron.IpcRendererEvent, importing: boolean) =>
      cb(importing);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  previewRomFolder: (
    system: EmulatorSystem,
    folderPath: string,
    scanSubfolders: boolean
  ) =>
    ipcRenderer.invoke("previewRomFolder", system, folderPath, scanSubfolders),
  getEmulatorRomPaths: (system: EmulatorSystem) =>
    ipcRenderer.invoke("getEmulatorRomPaths", system),
  addEmulatorRomPath: (system: EmulatorSystem, folderPath: string) =>
    ipcRenderer.invoke("addEmulatorRomPath", system, folderPath),
  removeEmulator: (
    system: EmulatorSystem,
    options?: { removeGames?: boolean }
  ) => ipcRenderer.invoke("removeEmulator", system, options),
  checkEmulatorExecutable: (system: EmulatorSystem) =>
    ipcRenderer.invoke("checkEmulatorExecutable", system),
  importLaunchboxRoms: (
    system: EmulatorSystem,
    folders: { path: string; scanSubfolders: boolean }[],
    language: string
  ) => ipcRenderer.invoke("importLaunchboxRoms", system, folders, language),
  cancelLaunchboxImport: (requestId: string) =>
    ipcRenderer.invoke("cancelLaunchboxImport", requestId),
  scanPs2Memcards: (input: Ps2MemcardScanInput) =>
    ipcRenderer.invoke("scanPs2Memcards", input),
  cancelPs2MemcardScan: (requestId: string) =>
    ipcRenderer.invoke("cancelPs2MemcardScan", requestId),
  onPs2MemcardScanProgress: (
    requestId: string,
    cb: (payload: Ps2MemcardScanProgress) => void
  ) => {
    const channel = `on-ps2-memcard-scan-progress-${requestId}`;
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) =>
      cb(payload as Ps2MemcardScanProgress);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  listPs2MemcardSaves: (): Promise<Ps2MemoryCardSaveRecord[]> =>
    ipcRenderer.invoke("listPs2MemcardSaves"),
  forgetPs2MemcardSave: (cardFilePath: string, folderName: string) =>
    ipcRenderer.invoke("forgetPs2MemcardSave", cardFilePath, folderName),
  forgetPs2MemcardCard: (cardFilePath: string) =>
    ipcRenderer.invoke("forgetPs2MemcardCard", cardFilePath),
  exportPs2Save: (
    cardFilePath: string,
    folderName: string,
    suggestedName: string
  ): Promise<Ps2ExportResult> =>
    ipcRenderer.invoke(
      "exportPs2Save",
      cardFilePath,
      folderName,
      suggestedName
    ),
  scanPs1Memcards: (input: Ps2MemcardScanInput) =>
    ipcRenderer.invoke("scanPs1Memcards", input),
  cancelPs1MemcardScan: (requestId: string) =>
    ipcRenderer.invoke("cancelPs1MemcardScan", requestId),
  onPs1MemcardScanProgress: (
    requestId: string,
    cb: (payload: Ps2MemcardScanProgress) => void
  ) => {
    const channel = `on-ps1-memcard-scan-progress-${requestId}`;
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) =>
      cb(payload as Ps2MemcardScanProgress);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  listPs1MemcardSaves: (): Promise<Ps2MemoryCardSaveRecord[]> =>
    ipcRenderer.invoke("listPs1MemcardSaves"),
  forgetPs1MemcardSave: (cardFilePath: string, identifier: string) =>
    ipcRenderer.invoke("forgetPs1MemcardSave", cardFilePath, identifier),
  forgetPs1MemcardCard: (cardFilePath: string) =>
    ipcRenderer.invoke("forgetPs1MemcardCard", cardFilePath),
  exportPs1Save: (
    cardFilePath: string,
    identifier: string,
    suggestedName: string
  ): Promise<Ps2ExportResult> =>
    ipcRenderer.invoke(
      "exportPs1Save",
      cardFilePath,
      identifier,
      suggestedName
    ),
  uploadEmulationSave: (
    platform: EmulationSavePlatform,
    cardFilePath: string,
    folderName: string
  ): Promise<EmulationCloudSave> =>
    ipcRenderer.invoke(
      "uploadEmulationSave",
      platform,
      cardFilePath,
      folderName
    ),
  uploadWiiEmulationSave: (
    dataBinPath: string,
    objectId: string
  ): Promise<EmulationCloudSave> =>
    ipcRenderer.invoke("uploadWiiEmulationSave", dataBinPath, objectId),
  uploadEmulationSavesForCard: (
    platform: EmulationSavePlatform,
    cardFilePath: string
  ): Promise<{ uploaded: number; total: number }> =>
    ipcRenderer.invoke("uploadEmulationSavesForCard", platform, cardFilePath),
  onEmulationBackupProgress: (
    cb: (payload: EmulationBackupProgress) => void
  ) => {
    const channel = "on-emulation-backup-progress";
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) =>
      cb(payload as EmulationBackupProgress);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  getActiveEmulationBackups: (): Promise<EmulationBackupProgress[]> =>
    ipcRenderer.invoke("getActiveEmulationBackups"),
  listEmulationSaves: (
    platform: EmulationSavePlatform,
    objectId?: string | null
  ): Promise<EmulationCloudSave[]> =>
    ipcRenderer.invoke("listEmulationSaves", platform, objectId),
  listLocalEmulationSaves: (
    platform: EmulationSavePlatform
  ): Promise<Ps2MemoryCardSaveRecord[]> =>
    ipcRenderer.invoke("listLocalEmulationSaves", platform),
  getMemcardRestoreTargets: (
    platform: EmulationSavePlatform,
    metadata?: EmulationSaveMetadata | Record<string, unknown> | null
  ): Promise<MemcardRestoreTarget[]> =>
    ipcRenderer.invoke("getMemcardRestoreTargets", platform, metadata),
  inspectMemcard: (
    platform: EmulationSavePlatform,
    cardFilePath: string
  ): Promise<MemcardFormatState> =>
    ipcRenderer.invoke("inspectMemcard", platform, cardFilePath),
  restoreEmulationSave: (
    platform: EmulationSavePlatform,
    saveId: string,
    targetCardFilePath: string,
    metadata?: EmulationSaveMetadata | Record<string, unknown> | null,
    sourceFileName?: string
  ): Promise<MemcardRestoreResult> =>
    ipcRenderer.invoke(
      "restoreEmulationSave",
      platform,
      saveId,
      targetCardFilePath,
      metadata,
      sourceFileName
    ),
  deleteEmulationSave: (saveId: string): Promise<void> =>
    ipcRenderer.invoke("deleteEmulationSave", saveId),
  updateEmulationSaveLabel: (
    saveId: string,
    label: string
  ): Promise<EmulationCloudSave> =>
    ipcRenderer.invoke("updateEmulationSaveLabel", saveId, label),
  removeGameFromFavorites: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("removeGameFromFavorites", shop, objectId),
  removeGameFromBacklog: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("removeGameFromBacklog", shop, objectId),
  installGptkFromDmg: (
    dmgPath: string,
    targetCrossOverAppPath?: string | null
  ) =>
    ipcRenderer.invoke(
      "installGptkFromDmg",
      dmgPath,
      targetCrossOverAppPath
    ) as Promise<{
      success: boolean;
      d3dmetalVersion: string | null;
      unmounted: boolean;
      error?: string;
    }>,
};
