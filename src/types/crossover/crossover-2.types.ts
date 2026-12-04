import type { CrossOverGraphicsBackend, CrossOverSyncMode } from "./crossover-1.types";

export interface RedWineBottleConfig {
  graphicsBackend: CrossOverGraphicsBackend;
  syncMode: CrossOverSyncMode;
  windowsVersion: "win10" | "win11" | "win7";
  rosettaAvx: boolean;
  metalHud: boolean;
  highResolutionMode: boolean;
  audioDriver: "coreaudio";
  sdlGamepadEnabled: boolean;
  tlsModernEnabled: boolean;
}

export type BloodWineRuntimeMode = "bloodwine_standalone" | "crossover";

export interface BloodWineRuntimeStatus {
  installed: boolean;
  runtimeRoot: string;
  wineBinaryPath: string | null;
  wineserverBinaryPath: string | null;
  engineVersion: string | null;
  d3dmetalInstalled: boolean;
  d3dmetalVersion: string | null;
  dxmtInstalled: boolean;
  activeMode: BloodWineRuntimeMode;
  appleGptkUrl: string;
}

export interface GptkInstallResult {
  success: boolean;
  d3dmetalVersion: string | null;
  unmounted: boolean;
  error?: string;
}
