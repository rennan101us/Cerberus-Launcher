import type { Ps2MemcardScanInput, Ps2MemcardScanProgress, Ps2MemoryCardSaveRecord, Ps2ExportResult, EmulatorConfig, EmulatorSystem, EmulationBackupProgress, RetroArchConfig, EmulationCloudSave, EmulationSaveMetadata, EmulationSavePlatform, MemcardFormatState, MemcardRestoreResult, MemcardRestoreTarget } from "@types";

export interface Emulation2ElectronApi {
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
    ) => () => void;
  onRetroArchImportStatus: (cb: (importing: boolean) => void) => () => void;
  previewRetroArchRomFolder: (
      folderPath: string,
      scanSubfolders: boolean
    ) => Promise<{ fileCount: number }>;
  checkRetroArchExecutable: () => Promise<{ exists: boolean }>;
  removeRetroArch: (options?: {
      removeGames?: boolean;
    }) => Promise<RetroArchConfig>;
  addRetroArchRomFolder: (
      folderPath: string,
      scanSubfolders: boolean
    ) => Promise<RetroArchConfig>;
  changeRetroArchRomFolder: (
      folderId: string,
      newPath: string
    ) => Promise<RetroArchConfig>;
  removeRetroArchRomFolder: (folderId: string) => Promise<RetroArchConfig>;
  toggleRetroArchSubfolders: (
      folderId: string,
      scanSubfolders: boolean
    ) => Promise<RetroArchConfig>;
  previewRomFolder: (
      system: EmulatorSystem,
      folderPath: string,
      scanSubfolders: boolean
    ) => Promise<{ fileCount: number; sizeBytes: number }>;
  getEmulatorRomPaths: (system: EmulatorSystem) => Promise<string[]>;
  addEmulatorRomPath: (
      system: EmulatorSystem,
      folderPath: string
    ) => Promise<boolean>;
  removeEmulator: (
      system: EmulatorSystem,
      options?: { removeGames?: boolean }
    ) => Promise<EmulatorConfig>;
  checkEmulatorExecutable: (
      system: EmulatorSystem
    ) => Promise<{ exists: boolean }>;
  importLaunchboxRoms: (
      system: EmulatorSystem,
      folders: { path: string; scanSubfolders: boolean }[],
      language: string
    ) => Promise<{ requestId: string }>;
  cancelLaunchboxImport: (requestId: string) => Promise<void>;
  scanPs2Memcards: (
      input: Ps2MemcardScanInput
    ) => Promise<{ requestId: string }>;
  cancelPs2MemcardScan: (requestId: string) => Promise<void>;
  onPs2MemcardScanProgress: (
      requestId: string,
      cb: (payload: Ps2MemcardScanProgress) => void
    ) => () => void;
  listPs2MemcardSaves: () => Promise<Ps2MemoryCardSaveRecord[]>;
  forgetPs2MemcardSave: (
      cardFilePath: string,
      folderName: string
    ) => Promise<void>;
  forgetPs2MemcardCard: (cardFilePath: string) => Promise<void>;
  exportPs2Save: (
      cardFilePath: string,
      folderName: string,
      suggestedName: string
    ) => Promise<Ps2ExportResult>;
  scanPs1Memcards: (
      input: Ps2MemcardScanInput
    ) => Promise<{ requestId: string }>;
  cancelPs1MemcardScan: (requestId: string) => Promise<void>;
  onPs1MemcardScanProgress: (
      requestId: string,
      cb: (payload: Ps2MemcardScanProgress) => void
    ) => () => void;
  listPs1MemcardSaves: () => Promise<Ps2MemoryCardSaveRecord[]>;
  forgetPs1MemcardSave: (
      cardFilePath: string,
      identifier: string
    ) => Promise<void>;
  forgetPs1MemcardCard: (cardFilePath: string) => Promise<void>;
  exportPs1Save: (
      cardFilePath: string,
      identifier: string,
      suggestedName: string
    ) => Promise<Ps2ExportResult>;
  uploadEmulationSave: (
      platform: EmulationSavePlatform,
      cardFilePath: string,
      folderName: string
    ) => Promise<EmulationCloudSave>;
  uploadWiiEmulationSave: (
      dataBinPath: string,
      objectId: string
    ) => Promise<EmulationCloudSave>;
  uploadEmulationSavesForCard: (
      platform: EmulationSavePlatform,
      cardFilePath: string
    ) => Promise<{ uploaded: number; total: number }>;
  onEmulationBackupProgress: (
      cb: (payload: EmulationBackupProgress) => void
    ) => () => void;
  getActiveEmulationBackups: () => Promise<EmulationBackupProgress[]>;
  listEmulationSaves: (
      platform: EmulationSavePlatform,
      objectId?: string | null
    ) => Promise<EmulationCloudSave[]>;
  listLocalEmulationSaves: (
      platform: EmulationSavePlatform
    ) => Promise<Ps2MemoryCardSaveRecord[]>;
  getMemcardRestoreTargets: (
      platform: EmulationSavePlatform,
      metadata?: EmulationSaveMetadata | Record<string, unknown> | null
    ) => Promise<MemcardRestoreTarget[]>;
  inspectMemcard: (
      platform: EmulationSavePlatform,
      cardFilePath: string
    ) => Promise<MemcardFormatState>;
  restoreEmulationSave: (
      platform: EmulationSavePlatform,
      saveId: string,
      targetCardFilePath: string,
      metadata?: EmulationSaveMetadata | Record<string, unknown> | null,
      sourceFileName?: string
    ) => Promise<MemcardRestoreResult>;
  deleteEmulationSave: (saveId: string) => Promise<void>;
  updateEmulationSaveLabel: (
      saveId: string,
      label: string
    ) => Promise<EmulationCloudSave>;
  onArchiveDeletionPrompt: (
      cb: (archivePaths: string[]) => void
    ) => () => void;
  linkRetroAchievementsEmulatorAccount: (
      username: string,
      password: string
    ) => Promise<boolean>;
  importThemeSoundFromStore: (
      themeId: string,
      themeName: string,
      storeUrl: string
    ) => Promise<void>;
  returnToLauncherFromGame?: () => Promise<void>;
}
