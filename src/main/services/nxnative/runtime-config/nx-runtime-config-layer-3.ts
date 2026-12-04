import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Game, NxGameRuntimeConfig } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { NxPathsService } from "../nx-paths";
import { NxScannerService } from "../nx-scanner-service";
import {
  computeRecommendedOotMemCapGB,
  createDefaultRuntimeConfig,
} from "./default-runtime-config";
import { NxRuntimeConfigServiceLayer2 } from "./nx-runtime-config-layer-2";

export class NxRuntimeConfigServiceLayer3 extends NxRuntimeConfigServiceLayer2 {
  public static async loadRuntimeConfig(
    shop: "switch1" | "switch2",
    objectId: string
  ): Promise<NxGameRuntimeConfig> {
    const gameKey = levelKeys.game(shop, objectId);
    let game: Game | null = null;
    try {
      game = (await gamesSublevel.get(gameKey)) ?? null;
    } catch {
      game = null;
    }

    if (!game) {
      const altShop = shop === "switch2" ? "switch1" : "switch2";
      try {
        game =
          (await gamesSublevel.get(levelKeys.game(altShop, objectId))) ?? null;
      } catch {
        game = null;
      }
    }

    const titleId = game?.switchTitleId || objectId;
    const isOot = this.isOotGame(titleId, game?.title);
    const isOrbitals = this.isOrbitalsGame(titleId, game?.title);

    let config: NxGameRuntimeConfig | null = null;

    if (game?.switchRuntimeConfig) {
      config = {
        ...createDefaultRuntimeConfig(isOot, isOrbitals),
        ...game.switchRuntimeConfig,
      };
    } else {
      // Try reading existing env.txt from canonical macOS AppSupport first, then configured AppSupport, then .app bundle
      const canonicalDir = this.getCanonicalMacNxNativeDataDir();
      const appSupport = await NxPathsService.getAppSupportDirectory();
      const candidates = Array.from(
        new Set(
          [
            path.join(canonicalDir, titleId.toUpperCase(), "env.txt"),
            path.join(appSupport, titleId.toUpperCase(), "env.txt"),
            path.join(
              NxPathsService.getDefaultAppSupportDirectory(),
              titleId.toUpperCase(),
              "env.txt"
            ),
            game?.switchPortedAppPath
              ? path.join(
                  game.switchPortedAppPath,
                  "Contents",
                  "Resources",
                  "dm",
                  "env.txt"
                )
              : "",
          ].filter(Boolean)
        )
      );

      for (const file of candidates) {
        if (fs.existsSync(file)) {
          config = this.parseEnvContent(fs.readFileSync(file, "utf8"), isOot);
          break;
        }
      }
    }

    if (!config) {
      config = createDefaultRuntimeConfig(isOot, isOrbitals);
      if (game?.switchPortedAppPath) {
        const langs = NxScannerService.getSupportedLanguages(
          game.switchPortedAppPath
        );
        config.gameLanguage = langs.defaultLanguage;
      }
    }

    // Auto-detect matching preset if selectedPresetId is not explicitly set
    if (!config.selectedPresetId) {
      const presets = this.getBuiltInPresets(titleId, game?.title);
      const match = presets.find(
        (p) =>
          p.config.enable60FPS === config?.enable60FPS &&
          p.config.isDockedMode === config?.isDockedMode &&
          p.config.enableMetalFXUpscale === config?.enableMetalFXUpscale &&
          p.config.enableGameMode === config?.enableGameMode
      );
      if (match) {
        config.selectedPresetId = match.id;
      }
    }

    return config;
  }

  public static buildEnvEntries(
    config: NxGameRuntimeConfig,
    options: {
      titleId?: string | null;
      appPath?: string | null;
      isOot: boolean;
      supports120Hz: boolean;
      overlayString?: string | null;
      savePath?: string | null;
      saveSyncPath?: string | null;
    }
  ): Record<string, string> {
    const resolvedFpsTarget =
      config.fpsTarget === 30 ||
      config.fpsTarget === 40 ||
      config.fpsTarget === 60
        ? config.fpsTarget
        : config.enable60FPS
          ? 60
          : 30;
    const use120HzLink = resolvedFpsTarget === 60 && options.supports120Hz;
    const clampedMaxK = config.ootFrameGenMaxK === 2 ? 2 : 4;

    const dict: Record<string, string> = {
      DM_FPS_TARGET: String(resolvedFpsTarget),
      DM_METAL_HUD: config.enableMetalHUD ? "1" : "0",
      DM_OPMODE: config.isDockedMode ? "1" : "0",
      DM_RENDER_SCALE: config.renderScale.toFixed(2),
      DM_PRESENT_UPSCALE: config.enableMetalFXUpscale ? "metalfx" : "off",
      DM_FULLSCREEN: config.enableGameMode ? "1" : "0",
      DM_ENABLE_GAMEPAD_PROFILE: config.enableGamepadProfile ? "1" : "0",
      DM_DISABLE_GAMEPAD_REMAP: config.enableGamepadProfile ? "0" : "1",
      DM_LAUNCHER: "0",
    };

    if (
      typeof config.anisotropicFiltering === "number" &&
      config.anisotropicFiltering > 0
    ) {
      dict.DM_NVN_ANISO = String(config.anisotropicFiltering);
    }
    if (config.enableMetal4Pipelines !== undefined) {
      dict.DM_PSO_MTL4 = config.enableMetal4Pipelines ? "1" : "0";
    }
    if (config.enablePipelinePrebuild !== undefined) {
      dict.DM_PSO_PREBUILD = config.enablePipelinePrebuild ? "1" : "0";
    }

    if (config.controllerProfileId) {
      dict.DM_CONTROLLER_PROFILE_ID = config.controllerProfileId;
    }
    if (config.gameLanguage?.trim()) {
      dict.DM_LANG = config.gameLanguage.trim();
    }
    if (config.selectedPresetId) {
      dict.DM_PRESET_ID = config.selectedPresetId;
    }

    const isOrbitals = this.isOrbitalsGame(options.titleId, options.appPath);

    if (config.ootExperimentalFrameGen) {
      dict.DM_FRAMEGEN = "1";
      dict.DM_SLOWFRAME = "1";
      if (use120HzLink) {
        dict.DM_FRAMEGEN_MAXK = String(clampedMaxK);
        dict.DM_PRESENT_LINK = "2";
        dict.DM_SCREEN_MATCH = "0";
      } else {
        dict.DM_FRAMEGEN_MAXK = "2";
        dict.DM_PRESENT_LINK = "1";
        dict.DM_SCREEN_MATCH = "1";
      }
    } else if (options.isOot || isOrbitals) {
      dict.DM_FRAMEGEN = "0";
      dict.DM_SLOWFRAME = "0";
      dict.DM_SCREEN_MATCH = "1";
    }

    if (options.overlayString) {
      dict.DM_ROMFS_OVERLAY = options.overlayString;
    }
    if (options.savePath) {
      dict.DM_SAVE = options.savePath;
    }
    if (options.saveSyncPath) {
      dict.DM_SAVE_SYNC = options.saveSyncPath;
    }

    if (options.isOot) {
      dict.DM_UPSCALER = config.ootUpscalerMode;
      dict.DM_SHARPEN = config.ootSharpen.toFixed(2);
      dict.DM_FIXED_RESOLUTION = config.ootFixedResolution ? "1" : "0";
      dict.DM_DYNAMIC_RESOLUTION = config.ootFixedResolution ? "0" : "1";
      dict.DM_FIXED_SCALE = config.ootFixedScale.toFixed(2);
      dict.DM_GFX_SCALE = String(config.ootGfxScaleTier);
      dict.DM_MIC = config.ootMicrophone ? "1" : "0";
      dict.DM_OOT_MOTION_BLUR = config.ootMotionBlur ? "1" : "0";
      dict.DM_NVN_COND_CONSERVATIVE = "1";
      dict.DM_FPS_HOLD = "off";
      dict.DM_THERMAL_CAP = "0";
      dict.DM_RT = "0";
      dict.DM_NVN_RT_LOSSY = "1";
      dict.DM_NVN_POOL_SKIP_RETIRED = "1";
      dict.DM_TEX_RELEASE = "0";
      dict.DM_RES_PRESET = config.ootResolutionPreset === "potato" ? "1" : "0";
      dict.DM_NVN_ANISO = String(config.anisotropicFiltering ?? 16);
      dict.DM_PSO_MTL4 = config.enableMetal4Pipelines === false ? "0" : "1";
      dict.DM_PSO_PREBUILD =
        config.enablePipelinePrebuild === false ? "0" : "1";
      dict.DM_NVN_TEX_MIP_SKIP = String(config.textureMipSkip ?? 0);
      dict.DM_MEM_CAP_GB = String(
        config.memCapGB ?? computeRecommendedOotMemCapGB()
      );

      const freeTmp = NxPathsService.getDiskFreeBytes(os.tmpdir());
      const useGuestFile =
        config.oot16GBRamMode && freeTmp >= 12 * 1024 * 1024 * 1024;
      dict.DM_GUEST_FILE = useGuestFile ? "1" : "0";
      if (useGuestFile) dict.DM_GUEST_FILE_CHUNK = "1G";
    }

    if (isOrbitals) {
      dict.DM_NVN_ENC_THREAD = "1";
      dict.DM_FRAME_WG = "1";
      dict.DM_PSO_PREBUILD = "1";
      dict.DM_HDR = "0";
      dict.DM_UE_TEXTURE_POOL = "1000";
      dict.DM_NVN_COND_CONSERVATIVE = "1";
      dict.DM_NVN_RT_LOSSY = "1";
      dict.DM_NVN_POOL_SKIP_RETIRED = "1";
      dict.DM_TEX_RELEASE = "0";
      dict.DM_THERMAL_CAP = "0";
      dict.DM_FPS_HOLD = "off";
      dict.DM_DYNAMIC_RESOLUTION = "1";
      dict.DM_PRESENT_UPSCALE = "off";
    }

    return dict;
  }

  protected static isCloudDocsPath(value: string): boolean {
    const normalized = value.toLowerCase();
    return (
      normalized.includes("clouddocs") ||
      normalized.includes("mobile documents")
    );
  }
}
