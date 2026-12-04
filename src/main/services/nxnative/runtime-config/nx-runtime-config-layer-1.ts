import os from "node:os";
import path from "node:path";
import type { NxGameRuntimeConfig } from "@types";
import { createDefaultRuntimeConfig } from "./default-runtime-config";

export class NxRuntimeConfigServiceLayer1 {
  public static getCanonicalMacNxNativeDataDir(homeDir = os.homedir()): string {
    return path.join(homeDir, "Library", "Application Support", "nxnative");
  }

  public static getCanonicalMacNxNativeLogsDir(homeDir = os.homedir()): string {
    return path.join(homeDir, "Library", "Logs", "nxnative");
  }

  public static isOotGame(
    titleId?: string | null,
    title?: string | null
  ): boolean {
    if (titleId?.toUpperCase() === "0400486024DEC000") return true;
    if (title?.toLowerCase().includes("ocarina")) return true;
    return false;
  }

  public static isOrbitalsGame(
    titleId?: string | null,
    title?: string | null
  ): boolean {
    const tid = titleId?.toUpperCase();
    if (tid === "040032B023CA4000" || tid === "040004F027560000") return true;
    if (title?.toLowerCase().includes("orbitals")) return true;
    return false;
  }

  public static parseEnvContent(
    text: string,
    isOot = false
  ): NxGameRuntimeConfig {
    const cfg = createDefaultRuntimeConfig(isOot);
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || !line.includes("=")) continue;
      const idx = line.indexOf("=");
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();

      switch (key) {
        case "DM_PRESET_ID":
          cfg.selectedPresetId = val || null;
          break;
        case "DM_FPS_TARGET": {
          const fps = Number.parseInt(val, 10);
          if (fps === 30 || fps === 40 || fps === 60) {
            cfg.fpsTarget = fps;
            cfg.enable60FPS = fps === 60;
          } else {
            cfg.enable60FPS = val === "60";
            cfg.fpsTarget = cfg.enable60FPS ? 60 : 30;
          }
          break;
        }
        case "DM_METAL_HUD":
          cfg.enableMetalHUD = val === "1";
          break;
        case "DM_OPMODE":
          cfg.isDockedMode = val !== "0";
          break;
        case "DM_RENDER_SCALE": {
          const n = Number.parseFloat(val);
          if (Number.isFinite(n) && n >= 0.5 && n <= 1.0) cfg.renderScale = n;
          break;
        }
        case "DM_PRESENT_UPSCALE":
          cfg.enableMetalFXUpscale =
            val.toLowerCase() === "metalfx" || val === "1";
          break;
        case "DM_NVN_ANISO": {
          const aniso = Number.parseInt(val, 10);
          if (
            aniso === 0 ||
            aniso === 2 ||
            aniso === 4 ||
            aniso === 8 ||
            aniso === 16
          ) {
            cfg.anisotropicFiltering = aniso;
          }
          break;
        }
        case "DM_NVN_TEX_MIP_SKIP": {
          const mip = Number.parseInt(val, 10);
          if (mip === 0 || mip === 256 || mip === 512) {
            cfg.textureMipSkip = mip;
          }
          break;
        }
        case "DM_PSO_MTL4":
          cfg.enableMetal4Pipelines = val !== "0";
          break;
        case "DM_PSO_PREBUILD":
          cfg.enablePipelinePrebuild = val !== "0";
          break;
        case "DM_MEM_CAP_GB": {
          const cap = Number.parseInt(val, 10);
          if (Number.isFinite(cap) && cap >= 8 && cap <= 48) {
            cfg.memCapGB = cap;
          }
          break;
        }
        case "DM_FULLSCREEN":
          cfg.enableGameMode = val !== "0";
          break;
        case "DM_ENABLE_GAMEPAD_PROFILE":
          cfg.enableGamepadProfile = val !== "0";
          break;
        case "DM_DISABLE_GAMEPAD_REMAP":
          cfg.enableGamepadProfile = val !== "1";
          break;
        case "DM_CONTROLLER_PROFILE_ID":
          cfg.controllerProfileId = val || null;
          break;
        case "DM_LANG":
          cfg.gameLanguage = val || null;
          break;
        case "DM_FRAMEGEN":
          cfg.ootExperimentalFrameGen = val === "1";
          break;
        case "DM_FRAMEGEN_MAXK": {
          const k = Number.parseInt(val, 10);
          if (k === 2 || k === 4) cfg.ootFrameGenMaxK = k;
          break;
        }
        case "DM_UPSCALER":
          if (val === "off" || val === "metalfx" || val === "game") {
            cfg.ootUpscalerMode = val;
          }
          break;
        case "DM_SHARPEN": {
          const s = Number.parseFloat(val);
          if (Number.isFinite(s) && s >= 0 && s <= 1) cfg.ootSharpen = s;
          break;
        }
        case "DM_FIXED_RESOLUTION":
          cfg.ootFixedResolution = val === "1";
          break;
        case "DM_GFX_SCALE": {
          const t = Number.parseInt(val, 10);
          if (t === 0 || t === 1 || t === 2) cfg.ootGfxScaleTier = t;
          break;
        }
        case "DM_MIC":
          cfg.ootMicrophone = val === "1";
          break;
        case "DM_OOT_MOTION_BLUR":
          cfg.ootMotionBlur = val !== "0";
          break;
        case "DM_RES_PRESET":
          cfg.ootResolutionPreset = val === "1" ? "potato" : "normal";
          break;
        case "DM_GUEST_FILE":
          cfg.oot16GBRamMode = val === "1";
          break;
      }
    }
    return cfg;
  }
}
