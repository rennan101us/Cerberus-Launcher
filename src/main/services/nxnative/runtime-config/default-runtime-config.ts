import os from "node:os";
import type { NxGameRuntimeConfig } from "@types";

export const NXN_MAGIC_HEADER = Buffer.from([
  0x4e, 0x58, 0x4e, 0x5f, 0x50, 0x52, 0x45, 0x53, 0x45, 0x54, 0x01, 0x00,
]); // "NXN_PRESET\x01\x00"

export const KNOWN_ROMFS_DIRS = new Set([
  "actor",
  "anim",
  "animation",
  "audio",
  "bg",
  "bootup",
  "camera",
  "common",
  "data",
  "effect",
  "event",
  "font",
  "font2",
  "gamedata",
  "layout",
  "map",
  "message",
  "model",
  "movie",
  "nav",
  "pack",
  "param",
  "particles",
  "physics",
  "player",
  "region",
  "resource",
  "scene",
  "sound",
  "stage",
  "stream",
  "system",
  "terrain",
  "text",
  "texture",
  "ui",
  "voice",
]);

export const KNOWN_ASSET_EXTS = new Set([
  ".zs",
  ".blarc",
  ".bntx",
  ".bfotf",
  ".sarc",
  ".bars",
  ".bfres",
  ".bwav",
  ".pack",
  ".szs",
  ".arc",
]);

export const BASE_MANAGED_ENV_KEYS = new Set([
  "DM_PRESET_ID",
  "DM_FPS_TARGET",
  "DM_METAL_HUD",
  "DM_OPMODE",
  "DM_RENDER_SCALE",
  "DM_PRESENT_UPSCALE",
  "DM_FULLSCREEN",
  "DM_ENABLE_GAMEPAD_PROFILE",
  "DM_DISABLE_GAMEPAD_REMAP",
  "DM_LAUNCHER",
  "DM_CONTROLLER_PROFILE_ID",
  "DM_LANG",
  "DM_ROMFS_OVERLAY",
  "DM_FRAMEGEN",
  "DM_FRAMEGEN_MAXK",
  "DM_PRESENT_LINK",
  "DM_SLOWFRAME",
  "DM_SCREEN_MATCH",
  "DM_NVN_ENC_THREAD",
  "DM_FRAME_WG",
  "DM_PSO_MTL4",
  "DM_PSO_PREBUILD",
  "DM_NVN_ANISO",
  "DM_HDR",
  "DM_UE_TEXTURE_POOL",
  "DM_MTL_MAX_CONCURRENT_COMPILE",
]);

export const OOT_MANAGED_ENV_KEYS = new Set([
  "DM_UPSCALER",
  "DM_SHARPEN",
  "DM_FIXED_RESOLUTION",
  "DM_DYNAMIC_RESOLUTION",
  "DM_FIXED_SCALE",
  "DM_GFX_SCALE",
  "DM_MIC",
  "DM_OOT_MOTION_BLUR",
  "DM_NVN_COND_CONSERVATIVE",
  "DM_TEX_RELEASE",
  "DM_FPS_HOLD",
  "DM_THERMAL_CAP",
  "DM_RT",
  "DM_NVN_RT_LOSSY",
  "DM_NVN_POOL_SKIP_RETIRED",
  "DM_GUEST_FILE",
  "DM_GUEST_FILE_CHUNK",
  "DM_RES_PRESET",
  "DM_NVN_TEX_MIP_SKIP",
  "DM_MEM_CAP_GB",
]);

export function computeRecommendedOotMemCapGB(ramGB?: number): number {
  const detected =
    typeof ramGB === "number" && Number.isFinite(ramGB) && ramGB > 0
      ? ramGB
      : Math.round(os.totalmem() / (1024 * 1024 * 1024));
  if (detected === 16) return 15;
  return Math.max(8, Math.min(48, detected - 2));
}

export function createDefaultRuntimeConfig(
  isOot = false,
  isOrbitals = false
): NxGameRuntimeConfig {
  const ramGB = Math.round(os.totalmem() / (1024 * 1024 * 1024));
  const isLowRamMac = ramGB < 12;

  if (isOot) {
    return {
      selectedPresetId: isLowRamMac
        ? "builtin_oot_8gb"
        : "builtin_oot_balanced",
      enable60FPS: true,
      fpsTarget: 60,
      enableMetalHUD: false,
      isDockedMode: false,
      renderScale: isLowRamMac ? 0.5 : 0.67,
      enableMetalFXUpscale: true,
      anisotropicFiltering: 16,
      textureMipSkip: 512,
      enableMetal4Pipelines: true,
      enablePipelinePrebuild: true,
      memCapGB: computeRecommendedOotMemCapGB(ramGB),
      enableGameMode: true,
      enableGamepadProfile: true,
      controllerProfileId: null,
      playerProfileIds: null,
      gameLanguage: null,
      ootUpscalerMode: "metalfx",
      ootSharpen: 0.25,
      ootFixedResolution: true,
      ootFixedScale: 1.0,
      ootGfxScaleTier: 0,
      ootMicrophone: true,
      oot16GBRamMode: isLowRamMac,
      ootResolutionPreset: "normal",
      ootExperimentalFrameGen: false,
      ootFrameGenMaxK: 4,
      ootMotionBlur: true,
    };
  }

  return {
    selectedPresetId: null,
    enable60FPS: true,
    fpsTarget: 60,
    enableMetalHUD: false,
    isDockedMode: true,
    renderScale: 1.0,
    enableMetalFXUpscale: false,
    anisotropicFiltering: 0,
    textureMipSkip: 0,
    enableMetal4Pipelines: true,
    enablePipelinePrebuild: true,
    memCapGB: null,
    enableGameMode: true,
    enableGamepadProfile: true,
    controllerProfileId: null,
    playerProfileIds: null,
    gameLanguage: null,
    ootUpscalerMode: "off",
    ootSharpen: 0.25,
    ootFixedResolution: true,
    ootFixedScale: 1.0,
    ootGfxScaleTier: 0,
    ootMicrophone: true,
    oot16GBRamMode: false,
    ootResolutionPreset: "normal",
    ootExperimentalFrameGen: isOrbitals,
    ootFrameGenMaxK: 4,
    ootMotionBlur: true,
  };
}
