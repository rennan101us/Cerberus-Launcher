import type { GameShop, EmulatorConfig, EmulatorConfigMap, EmulatorSystem, EmulatorBinary, EmulatorInstallProgress, RecompilationActionResult, RecompilationInstallProgress, RecompilationPrepareProgress, Ps4PkgAccept, Ps4PkgCheck, Ps4PkgJobEvent, Ps4PkgResult, RecompilationInstallState, RecompilationRef, RecompilationRomSource, RecompilationRomState, EmulatorInstallResult, ResolvedInstallOption, DetectedRom, RetroArchConfig, RetroArchCoreName, RetroArchPlatform, RetroArchCoreInstallProgress, RetroArchCoreInstallResult, RetroArchExecutablePreview, RetroArchInstallOption, RetroArchInstallProgress, RetroArchInstallResult, RetroArchLocalBatteryCandidate } from "@types";

export interface Emulation1ElectronApi {
  getRetroArchLocalBatteryCandidates: (
      objectId: string,
      shop: GameShop
    ) => Promise<RetroArchLocalBatteryCandidate[]>;
  selectRetroArchLocalBattery: (
      objectId: string,
      shop: GameShop,
      romPath: string,
      signature: string
    ) => Promise<void>;
  selectEmulatorDestination: (
      objectId: string,
      shop: GameShop,
      rawPath: string,
      kind: "save" | "state"
    ) => Promise<{ canceled: boolean }>;
  removeEmulatorDestination: (
      objectId: string,
      shop: GameShop,
      rawPath: string,
      kind: "save" | "state"
    ) => Promise<void>;
  removeGameFromFavorites: (
      shop: GameShop,
      objectId: string
    ) => Promise<void>;
  removeGameFromBacklog: (
      shop: GameShop,
      objectId: string
    ) => Promise<void>;
  installGptkFromDmg: (
      dmgPath: string,
      targetCrossOverAppPath?: string | null
    ) => Promise<{
      success: boolean;
      d3dmetalVersion: string | null;
      unmounted: boolean;
      error?: string;
    }>;
  getEmulatorRomExtensions: (system: EmulatorSystem) => Promise<string[]>;
  removeGameFromLibrary: (shop: GameShop, objectId: string) => Promise<void>;
  getEmulatorConfigs: () => Promise<EmulatorConfigMap>;
  getEmulatorDiscIdentityStatus: (
      objectId: string,
      shop: GameShop
    ) => Promise<import("@types").EmulatorDiscIdentityStatus>;
  getShadps4DataDirStatus: () => Promise<
      import("@types").EmulatorSaveLocationStatus
    >;
  setShadps4DataDir: (dir: string | null) => Promise<EmulatorConfig>;
  detectEmulators: () => Promise<EmulatorConfigMap>;
  detectEmulator: (
      system: EmulatorSystem,
      options?: { includeDriveRoots?: boolean }
    ) => Promise<EmulatorConfig>;
  previewEmulatorExecutable: (
      system: EmulatorSystem,
      executablePath?: string | null
    ) => Promise<{
      executablePath: string;
      detectedVersion: string | null;
    } | null>;
  setEmulatorExecutablePath: (
      system: EmulatorSystem,
      executablePath: string | null
    ) => Promise<EmulatorConfig | null>;
  setEmulatorBiosPath: (
      system: EmulatorSystem,
      biosPath: string | null
    ) => Promise<EmulatorConfig>;
  addRomFolder: (
      system: EmulatorSystem,
      folderPath: string,
      scanSubfolders: boolean,
      language?: string
    ) => Promise<{ config: EmulatorConfig; unsupportedPackages: number }>;
  registerRomFolder: (
      system: EmulatorSystem,
      folderPath: string,
      scanSubfolders: boolean
    ) => Promise<EmulatorConfig>;
  removeRomFolder: (
      system: EmulatorSystem,
      folderId: string
    ) => Promise<EmulatorConfig>;
  listEmulatorRoms: (system: EmulatorSystem) => Promise<DetectedRom[]>;
  toggleRomFolderSubfolders: (
      system: EmulatorSystem,
      folderId: string,
      scanSubfolders: boolean
    ) => Promise<EmulatorConfig>;
  rescanEmulator: (
      system: EmulatorSystem,
      language?: string
    ) => Promise<{ config: EmulatorConfig; unsupportedPackages: number }>;
  checkShadps4TrophyKey: (
      executablePath: string | null
    ) => Promise<{ installed: boolean; path: string }>;
  checkEmulatorFirmware: (
      system: EmulatorSystem,
      executablePath: string | null
    ) => Promise<{ installed: boolean; path: string | null }>;
  checkEmulatorBios: (
      system: EmulatorSystem,
      executablePath: string | null,
      manualBiosPath?: string | null
    ) => Promise<{ installed: boolean; detectedPath: string | null }>;
  getEmulatorInstallOptions: (
      binary: EmulatorBinary
    ) => Promise<ResolvedInstallOption[]>;
  installEmulator: (
      binary: EmulatorBinary,
      optionId: string
    ) => Promise<EmulatorInstallResult>;
  onEmulatorInstallProgress: (
      cb: (payload: EmulatorInstallProgress) => void
    ) => () => void;
  getRecompilationInstallState: (
      ref: RecompilationRef
    ) => Promise<RecompilationInstallState | null>;
  installRecompilation: (
      ref: RecompilationRef,
      parentDirectory?: string
    ) => Promise<RecompilationActionResult>;
  uninstallRecompilation: (
      ref: RecompilationRef
    ) => Promise<RecompilationActionResult>;
  openRecompilationFolder: (
      ref: RecompilationRef
    ) => Promise<RecompilationActionResult>;
  playRecompilation: (
      ref: RecompilationRef
    ) => Promise<RecompilationActionResult>;
  closeRecompilation: (
      ref: RecompilationRef
    ) => Promise<RecompilationActionResult>;
  getRecompilationRomState: (
      ref: RecompilationRef
    ) => Promise<RecompilationRomState | null>;
  setRecompilationRom: (
      ref: RecompilationRef,
      choice: { source: RecompilationRomSource; path?: string }
    ) => Promise<RecompilationActionResult>;
  checkRecompilationRom: (
      ref: RecompilationRef,
      path: string
    ) => Promise<RecompilationActionResult>;
  extractRecompilationRomPkg: (
      ref: RecompilationRef,
      pkgPath: string
    ) => Promise<RecompilationActionResult>;
  hasPs4GameFolder: (shop: GameShop, objectId: string) => Promise<boolean>;
  checkPs4Pkg: (
      shop: GameShop,
      objectId: string,
      pkgPath: string,
      accept: Ps4PkgAccept
    ) => Promise<Ps4PkgCheck>;
  applyPs4Update: (
      shop: GameShop,
      objectId: string,
      pkgPath: string
    ) => Promise<Ps4PkgResult>;
  extractPs4GamePkg: (
      shop: GameShop,
      objectId: string,
      pkgPath?: string | null
    ) => Promise<Ps4PkgResult>;
  cancelPs4PkgJob: () => Promise<void>;
  onPs4PkgJob: (cb: (event: Ps4PkgJobEvent) => void) => () => void;
  onRecompilationInstallProgress: (
      cb: (payload: RecompilationInstallProgress) => void
    ) => () => void;
  prepareRecompilation: (
      ref: RecompilationRef
    ) => Promise<RecompilationActionResult>;
  onRecompilationPrepareProgress: (
      cb: (payload: RecompilationPrepareProgress) => void
    ) => () => void;
  getRetroArchConfig: () => Promise<RetroArchConfig>;
  detectRetroArch: (options?: {
      includeDriveRoots?: boolean;
    }) => Promise<RetroArchConfig>;
  previewRetroArchExecutable: (
      executablePath?: string | null
    ) => Promise<RetroArchExecutablePreview | null>;
  setRetroArchExecutablePath: (
      executablePath: string | null
    ) => Promise<RetroArchConfig | null>;
  setRetroArchCoresDir: (coresDir: string | null) => Promise<RetroArchConfig>;
  getRetroArchInstallOptions: () => Promise<RetroArchInstallOption[]>;
  installRetroArch: (optionId: string) => Promise<RetroArchInstallResult>;
  installRetroArchCore: (
      core: RetroArchCoreName
    ) => Promise<RetroArchCoreInstallResult>;
  installAllRetroArchCores: () => Promise<RetroArchCoreInstallResult[]>;
  onRetroArchCoreInstallProgress: (
      cb: (payload: RetroArchCoreInstallProgress) => void
    ) => () => void;
  onRetroArchInstallProgress: (
      cb: (payload: RetroArchInstallProgress) => void
    ) => () => void;
  importRetroArchRoms: (
      folders: { path: string; scanSubfolders: boolean }[],
      language: string
    ) => Promise<{ requestId: string }>;
  cancelRetroArchImport: (requestId: string) => Promise<void>;
  rescanRetroArch: (language?: string) => Promise<RetroArchConfig>;
  listRetroArchRoms: () => Promise<
      (DetectedRom & { platform: RetroArchPlatform })[]
    >;
  getActiveRetroArchImport: () => Promise<{
      requestId: string;
      phase: "scanning" | "matching" | "done";
      processed: number;
      total: number;
      percent: number;
      currentFile: string | null;
      status: "matched" | "unmatched" | null;
      discovered: number;
      matched: number;
      sizeBytes: number;
    } | null>;
}
