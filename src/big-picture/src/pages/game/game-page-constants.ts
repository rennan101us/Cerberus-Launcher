import type { SkuRegion } from "@types";

export const DESCRIPTION_SCROLL_STEP = 180;
export const DESCRIPTION_SCROLL_EDGE_TOLERANCE = 4;
export const DESCRIPTION_FOCUS_ENTRY_MARGIN = 32;
export const DESCRIPTION_SCROLL_ANIMATION_DURATION = 220;
export const DESCRIPTION_RETURN_MIN_VISIBLE_RATIO = 0.5;

export type ClassicsLaunchErrorCode = string;

export interface ClassicsLaunchNotice {
  title: string;
  message: string;
  kind: "error" | "success";
  opensSettings?: boolean;
}

export const CLASSICS_LAUNCH_FALLBACK: ClassicsLaunchNotice = {
  title: "Launch failed",
  message: "Cerberus could not launch this Classics game.",
  kind: "error",
};

export const CLASSICS_LAUNCH_NOTICES: Partial<
  Record<ClassicsLaunchErrorCode, ClassicsLaunchNotice>
> = {
  EMULATOR_NOT_CONFIGURED: {
    title: "Emulator not configured",
    message: "Configure the emulator for this platform before launching.",
    kind: "error",
    opensSettings: true,
  },
  BIOS_NOT_CONFIGURED: {
    title: "BIOS not configured",
    message: "Add the BIOS files for this platform before launching.",
    kind: "error",
    opensSettings: true,
  },
  RETROARCH_NOT_CONFIGURED: {
    title: "RetroArch not configured",
    message: "Configure RetroArch before launching this game.",
    kind: "error",
    opensSettings: true,
  },
  CORE_NOT_INSTALLED: {
    title: "Core not installed",
    message: "Download the RetroArch core for this platform before launching.",
    kind: "error",
    opensSettings: true,
  },
  PLATFORM_UNKNOWN: {
    title: "Platform not supported",
    message: "Cerberus could not identify an emulator for this platform.",
    kind: "error",
  },
  RECOMPILATION_NEEDS_SETUP: {
    title: "PC version not ready",
    message: "Open this game in Cerberus to choose the ROM for its PC version.",
    kind: "error",
  },
  NO_DISC: {
    title: "No disc found",
    message: "Add or rescan discs for this Classics game before launching.",
    kind: "error",
  },
  PKG_INSTALLING: {
    title: "Installing PKG",
    message:
      "Installing the package in RPCS3. Once it finishes, press Play again to launch the game.",
    kind: "success",
  },
  PKG_UNREADABLE: {
    title: "Unsupported PKG",
    message:
      "Cerberus could not read this package. Install and launch it from RPCS3 directly.",
    kind: "error",
  },
};

export const REGION_LABELS: Record<SkuRegion, string> = {
  US: "United States",
  EU: "Europe",
  JP: "Japan",
  KR: "Korea",
  ASIA: "Asia",
};

export function easeOutCubic(progress: number) {
  return 1 - Math.pow(1 - progress, 3);
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
