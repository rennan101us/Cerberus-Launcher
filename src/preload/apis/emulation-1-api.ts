import { ipcRenderer } from "electron";
import type { GameShop, EmulatorSystem, EmulatorBinary, EmulatorInstallProgress, RecompilationInstallProgress, RecompilationPrepareProgress, Ps4PkgAccept, Ps4PkgJobEvent, RecompilationRef, RecompilationRomSource, RetroArchCoreName, RetroArchCoreInstallProgress, RetroArchInstallProgress, RetroArchLocalBatteryCandidate } from "@types";

export const emulation1Api = {
  getRetroArchLocalBatteryCandidates: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke(
      "getRetroArchLocalBatteryCandidates",
      objectId,
      shop
    ) as Promise<RetroArchLocalBatteryCandidate[]>,
  selectRetroArchLocalBattery: (
    objectId: string,
    shop: GameShop,
    romPath: string,
    signature: string
  ) =>
    ipcRenderer.invoke(
      "selectRetroArchLocalBattery",
      objectId,
      shop,
      romPath,
      signature
    ) as Promise<void>,
  selectEmulatorDestination: (
    objectId: string,
    shop: GameShop,
    rawPath: string,
    kind: "save" | "state"
  ) =>
    ipcRenderer.invoke(
      "selectEmulatorDestination",
      objectId,
      shop,
      rawPath,
      kind
    ) as Promise<{ canceled: boolean }>,
  removeEmulatorDestination: (
    objectId: string,
    shop: GameShop,
    rawPath: string,
    kind: "save" | "state"
  ) =>
    ipcRenderer.invoke(
      "removeEmulatorDestination",
      objectId,
      shop,
      rawPath,
      kind
    ) as Promise<void>,
  getEmulatorConfigs: () => ipcRenderer.invoke("getEmulatorConfigs"),
  getEmulatorDiscIdentityStatus: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke("getEmulatorDiscIdentityStatus", objectId, shop),
  getShadps4DataDirStatus: () => ipcRenderer.invoke("getShadps4DataDirStatus"),
  setShadps4DataDir: (dir: string | null) =>
    ipcRenderer.invoke("setShadps4DataDir", dir),
  detectEmulators: () => ipcRenderer.invoke("detectEmulators"),
  detectEmulator: (
    system: EmulatorSystem,
    options?: { includeDriveRoots?: boolean }
  ) => ipcRenderer.invoke("detectEmulator", system, options),
  previewEmulatorExecutable: (
    system: EmulatorSystem,
    executablePath?: string | null
  ) => ipcRenderer.invoke("previewEmulatorExecutable", system, executablePath),
  setEmulatorExecutablePath: (
    system: EmulatorSystem,
    executablePath: string | null
  ) => ipcRenderer.invoke("setEmulatorExecutablePath", system, executablePath),
  setEmulatorBiosPath: (system: EmulatorSystem, biosPath: string | null) =>
    ipcRenderer.invoke("setEmulatorBiosPath", system, biosPath),
  addRomFolder: (
    system: EmulatorSystem,
    folderPath: string,
    scanSubfolders: boolean,
    language?: string
  ) =>
    ipcRenderer.invoke(
      "addRomFolder",
      system,
      folderPath,
      scanSubfolders,
      language
    ),
  registerRomFolder: (
    system: EmulatorSystem,
    folderPath: string,
    scanSubfolders: boolean
  ) =>
    ipcRenderer.invoke("registerRomFolder", system, folderPath, scanSubfolders),
  removeRomFolder: (system: EmulatorSystem, folderId: string) =>
    ipcRenderer.invoke("removeRomFolder", system, folderId),
  listEmulatorRoms: (system: EmulatorSystem) =>
    ipcRenderer.invoke("listEmulatorRoms", system),
  toggleRomFolderSubfolders: (
    system: EmulatorSystem,
    folderId: string,
    scanSubfolders: boolean
  ) =>
    ipcRenderer.invoke(
      "toggleRomFolderSubfolders",
      system,
      folderId,
      scanSubfolders
    ),
  rescanEmulator: (system: EmulatorSystem, language?: string) =>
    ipcRenderer.invoke("rescanEmulator", system, language),
  checkEmulatorFirmware: (
    system: EmulatorSystem,
    executablePath: string | null
  ) => ipcRenderer.invoke("checkEmulatorFirmware", system, executablePath),
  checkShadps4TrophyKey: (executablePath: string | null) =>
    ipcRenderer.invoke("checkShadps4TrophyKey", executablePath),
  checkEmulatorBios: (
    system: EmulatorSystem,
    executablePath: string | null,
    manualBiosPath?: string | null
  ) =>
    ipcRenderer.invoke(
      "checkEmulatorBios",
      system,
      executablePath,
      manualBiosPath ?? null
    ),
  getEmulatorInstallOptions: (binary: EmulatorBinary) =>
    ipcRenderer.invoke("getEmulatorInstallOptions", binary),
  installEmulator: (binary: EmulatorBinary, optionId: string) =>
    ipcRenderer.invoke("installEmulator", binary, optionId),
  onEmulatorInstallProgress: (
    cb: (payload: EmulatorInstallProgress) => void
  ) => {
    const listener = (_event: unknown, payload: EmulatorInstallProgress) =>
      cb(payload);
    ipcRenderer.on("on-emulator-install-progress", listener);
    return () =>
      ipcRenderer.removeListener("on-emulator-install-progress", listener);
  },
  getRecompilationInstallState: (ref: RecompilationRef) =>
    ipcRenderer.invoke("getRecompilationInstallState", ref),
  installRecompilation: (ref: RecompilationRef, parentDirectory?: string) =>
    ipcRenderer.invoke("installRecompilation", ref, parentDirectory),
  uninstallRecompilation: (ref: RecompilationRef) =>
    ipcRenderer.invoke("uninstallRecompilation", ref),
  openRecompilationFolder: (ref: RecompilationRef) =>
    ipcRenderer.invoke("openRecompilationFolder", ref),
  playRecompilation: (ref: RecompilationRef) =>
    ipcRenderer.invoke("playRecompilation", ref),
  closeRecompilation: (ref: RecompilationRef) =>
    ipcRenderer.invoke("closeRecompilation", ref),
  getRecompilationRomState: (ref: RecompilationRef) =>
    ipcRenderer.invoke("getRecompilationRomState", ref),
  setRecompilationRom: (
    ref: RecompilationRef,
    choice: { source: RecompilationRomSource; path?: string }
  ) => ipcRenderer.invoke("setRecompilationRom", ref, choice),
  checkRecompilationRom: (ref: RecompilationRef, path: string) =>
    ipcRenderer.invoke("checkRecompilationRom", ref, path),
  extractRecompilationRomPkg: (ref: RecompilationRef, pkgPath: string) =>
    ipcRenderer.invoke("extractRecompilationRomPkg", ref, pkgPath),
  hasPs4GameFolder: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("hasPs4GameFolder", shop, objectId),
  checkPs4Pkg: (
    shop: GameShop,
    objectId: string,
    pkgPath: string,
    accept: Ps4PkgAccept
  ) => ipcRenderer.invoke("checkPs4Pkg", shop, objectId, pkgPath, accept),
  applyPs4Update: (shop: GameShop, objectId: string, pkgPath: string) =>
    ipcRenderer.invoke("applyPs4Update", shop, objectId, pkgPath),
  extractPs4GamePkg: (
    shop: GameShop,
    objectId: string,
    pkgPath?: string | null
  ) => ipcRenderer.invoke("extractPs4GamePkg", shop, objectId, pkgPath),
  cancelPs4PkgJob: () => ipcRenderer.invoke("cancelPs4PkgJob"),
  onPs4PkgJob: (cb: (event: Ps4PkgJobEvent) => void) => {
    const listener = (_event: unknown, payload: Ps4PkgJobEvent) => cb(payload);
    ipcRenderer.on("on-ps4-pkg-job", listener);
    return () => ipcRenderer.removeListener("on-ps4-pkg-job", listener);
  },
  prepareRecompilation: (ref: RecompilationRef) =>
    ipcRenderer.invoke("prepareRecompilation", ref),
  onRecompilationPrepareProgress: (
    cb: (payload: RecompilationPrepareProgress) => void
  ) => {
    const listener = (_event: unknown, payload: RecompilationPrepareProgress) =>
      cb(payload);
    ipcRenderer.on("on-recompilation-prepare-progress", listener);
    return () =>
      ipcRenderer.removeListener("on-recompilation-prepare-progress", listener);
  },
  onRecompilationInstallProgress: (
    cb: (payload: RecompilationInstallProgress) => void
  ) => {
    const listener = (_event: unknown, payload: RecompilationInstallProgress) =>
      cb(payload);
    ipcRenderer.on("on-recompilation-install-progress", listener);
    return () =>
      ipcRenderer.removeListener("on-recompilation-install-progress", listener);
  },
  getRetroArchConfig: () => ipcRenderer.invoke("getRetroArchConfig"),
  detectRetroArch: (options?: { includeDriveRoots?: boolean }) =>
    ipcRenderer.invoke("detectRetroArch", options),
  previewRetroArchExecutable: (executablePath?: string | null) =>
    ipcRenderer.invoke("previewRetroArchExecutable", executablePath ?? null),
  setRetroArchExecutablePath: (executablePath: string | null) =>
    ipcRenderer.invoke("setRetroArchExecutablePath", executablePath),
  setRetroArchCoresDir: (coresDir: string | null) =>
    ipcRenderer.invoke("setRetroArchCoresDir", coresDir),
  getRetroArchInstallOptions: () =>
    ipcRenderer.invoke("getRetroArchInstallOptions"),
  installRetroArch: (optionId: string) =>
    ipcRenderer.invoke("installRetroArch", optionId),
  installRetroArchCore: (core: RetroArchCoreName) =>
    ipcRenderer.invoke("installRetroArchCore", core),
  installAllRetroArchCores: () =>
    ipcRenderer.invoke("installAllRetroArchCores"),
  onRetroArchCoreInstallProgress: (
    cb: (payload: RetroArchCoreInstallProgress) => void
  ) => {
    const listener = (_event: unknown, payload: RetroArchCoreInstallProgress) =>
      cb(payload);
    ipcRenderer.on("on-retroarch-core-install-progress", listener);
    return () =>
      ipcRenderer.removeListener(
        "on-retroarch-core-install-progress",
        listener
      );
  },
  onRetroArchInstallProgress: (
    cb: (payload: RetroArchInstallProgress) => void
  ) => {
    const listener = (_event: unknown, payload: RetroArchInstallProgress) =>
      cb(payload);
    ipcRenderer.on("on-retroarch-install-progress", listener);
    return () =>
      ipcRenderer.removeListener("on-retroarch-install-progress", listener);
  },
  importRetroArchRoms: (
    folders: { path: string; scanSubfolders: boolean }[],
    language: string
  ) => ipcRenderer.invoke("importRetroArchRoms", folders, language),
  cancelRetroArchImport: (requestId: string) =>
    ipcRenderer.invoke("cancelRetroArchImport", requestId),
};
