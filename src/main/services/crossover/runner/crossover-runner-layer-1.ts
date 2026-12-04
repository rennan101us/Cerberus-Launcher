import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { MacOSCompatibilityOptions, UserPreferences } from "@types";
import { db, levelKeys } from "@main/level";
import { MacControllerInputService } from "../../controllers/mac-controller-input-service";
import { DxmtConfigBuilder } from "../dxmt-config-builder";
import { ensureBottleReadyForGaming } from "../installer-safe-bottle";
import { GENERIC_PARENT_DIRS } from "./crossover-runner-shared";

export class CrossOverRunnerLayer1 {
  protected static installerRefresh: Promise<unknown> | null = null;

  public static async prepareLaunchEnvironment(
    compatibility?: MacOSCompatibilityOptions,
    bottleDir?: string
  ): Promise<Record<string, string>> {
    const backend = compatibility?.graphicsBackend ?? "d3dmetal";
    const syncMode = compatibility?.syncMode ?? "msync";
    const metalHud = compatibility?.metalHud ?? false;
    const rosettaAvx = compatibility?.rosettaAvx ?? true;
    const highRes = compatibility?.highResolutionMode ?? false;
    const dlssToMetalFx =
      compatibility?.dlssToMetalFx ?? backend === "d3dmetal";
    const frameGeneration = compatibility?.frameGeneration ?? "off";
    const forceVsync = compatibility?.forceVsync ?? false;
    const gameMode = compatibility?.gameMode ?? true;
    const translationLayer = compatibility?.translationLayer ?? "rosetta";

    const env: Record<string, string> = {
      ...(process.env as Record<string, string>),
      CX_GRAPHICS_BACKEND: backend,
      D3DM_ENABLE_METALFX: dlssToMetalFx ? "1" : "0",
      D3DM_SUPPORT_DXR: "1",
      DXMT_ENABLE_NVEXT: "1",
      D3DM_MTL4: "1",
    };

    if (dlssToMetalFx) {
      env.D3DM_ENABLE_NVAPI = "1";
    }

    if (forceVsync) {
      env.D3DM_VSYNC = "1";
      env.DXVK_SYNC_INTERVAL = "1";
      env.CERBERUS_FORCE_VSYNC = "1";
    }

    if (gameMode) {
      env.CERBERUS_MACOS_GAME_MODE = "1";
    }

    if (translationLayer === "fex") {
      env.WINE_TRANSLATION_LAYER = "fex";
      env.CX_FEX = "1";
    }

    if (compatibility?.preferredLanguage) {
      const { resolveGameLanguageEnv } = await import(
        "../../../../shared/game-language-utils"
      );
      const langEnv = resolveGameLanguageEnv(compatibility.preferredLanguage);
      if (langEnv) {
        env.LANG = langEnv.lang;
        env.LC_ALL = langEnv.lang;
        env.SteamAppLanguage = langEnv.steamLanguage;
        env.CERBERUS_GAME_LANGUAGE = compatibility.preferredLanguage;
      }
    }

    if (frameGeneration !== "off" || forceVsync) {
      const shimCandidates = [
        path.join(
          process.resourcesPath ?? "",
          "macos",
          "shims",
          "overlay_shim.dylib"
        ),
        path.join(
          process.cwd(),
          "resources",
          "macos",
          "shims",
          "overlay_shim.dylib"
        ),
      ];
      const shimPath = shimCandidates.find((candidate) =>
        fs.existsSync(candidate)
      );
      if (shimPath) {
        env.DYLD_INSERT_LIBRARIES = env.DYLD_INSERT_LIBRARIES
          ? `${shimPath}:${env.DYLD_INSERT_LIBRARIES}`
          : shimPath;
      }
      if (frameGeneration !== "off") {
        env.CERBERUS_FG_MODE = frameGeneration;
        env.NP_FRAMEGEN = "1";
      }
    }

    if (bottleDir) {
      env.WINEPREFIX = bottleDir;
      await ensureBottleReadyForGaming(bottleDir, {
        backend,
        syncMode,
        metalFx: dlssToMetalFx || frameGeneration !== "off",
        rosettaAvx,
      });
    }

    // Backend specifics
    switch (backend) {
      case "d3dmetal":
        env.WINED3DMETAL = "1";
        env.DXVK = "0";
        break;
      case "dxmt":
        env.DXMT = "1";
        env.WINED3DMETAL = "0";
        env.DXVK = "0";
        break;
      case "dxvk":
        env.DXVK = "1";
        env.WINED3DMETAL = "0";
        break;
      case "wined3d":
        env.WINED3DMETAL = "0";
        env.DXVK = "0";
        break;
    }

    // Sync mode
    switch (syncMode) {
      case "msync":
        env.WINEMSYNC = "1";
        env.WINEESYNC = "0";
        break;
      case "esync":
        env.WINEESYNC = "1";
        env.WINEMSYNC = "0";
        break;
      case "none":
        env.WINEMSYNC = "0";
        env.WINEESYNC = "0";
        break;
    }

    // Metal HUD & Benchmark Logging
    if (metalHud) {
      env.MTL_HUD_ENABLED = "1";
    }
    if (compatibility?.benchmarkRecording) {
      env.MTL_HUD_ENABLED = "1";
      env.MTL_HUD_LOG_ENABLED = "1";
      if (!metalHud) {
        env.MTL_HUD_OPACITY = "0";
      }
    }

    // DXMT Low-Latency Present Pacing / Frame Cap / Shader Threads
    if (backend === "dxmt") {
      const dxmtConfigPath = await DxmtConfigBuilder.writeProfileConfig(
        compatibility?.bottleName ?? "global-dx11",
        compatibility
      ).catch(() => null);
      if (dxmtConfigPath) {
        env.DXMT_CONFIG_FILE = dxmtConfigPath;
      }
    }

    // Raw HID Mouse mode (Recall / SteamDriver compatible)
    if (compatibility?.mouseInputMode === "raw_hid") {
      env.STEAMDRIVER_MOUSE = "hid";
      env.WINE_RAW_MOUSE = "1";
    }

    // Headphone Surround 3D (7.1 -> HRTF when supported by winecoreaudio.drv)
    if (compatibility?.headphoneSurround) {
      env.WINE_HEADPHONE_SURROUND = "1";
    }

    // Rosetta AVX
    if (rosettaAvx) {
      env.ROSETTA_ADVERTISE_AVX = "1";
    }

    // High resolution Retina
    if (highRes) {
      env.WINE_HIGH_DPI = "1";
    }

    // Low-latency Apple Silicon controller setup:
    // Auto-detects 8BitDo (VID 0x2dc8) USB/2.4GHz for direct 1000Hz HIDAPI polling,
    // while keeping Apple's native GameController framework (MFi) for official Xbox/DualSense Bluetooth pads.
    if (process.platform === "darwin") {
      const controllerResolution =
        await MacControllerInputService.resolveControllerEnv(
          compatibility?.controllerTransportMode ?? "auto"
        );
      Object.assign(env, controllerResolution.env);
    }

    // Custom user environment variables
    if (compatibility?.environmentVariables) {
      Object.assign(env, compatibility.environmentVariables);
    }

    return env;
  }

  public static async resolvePlayerName(): Promise<string> {
    try {
      const prefs = await db
        .get<string, UserPreferences | null>(levelKeys.userPreferences, {
          valueEncoding: "json",
        })
        .catch(() => null);
      const customName = prefs?.playerName?.trim();
      if (customName) return customName;
      const osUser = os.userInfo().username?.trim();
      if (osUser) return osUser;
    } catch {
      // ignore
    }
    return "Jogador";
  }

  protected static resolveGameScanRoot(executablePath: string): string {
    let dir = path.dirname(executablePath);
    for (let i = 0; i < 2; i++) {
      const base = path.basename(dir).toLowerCase();
      if (GENERIC_PARENT_DIRS.has(base)) {
        const parent = path.dirname(dir);
        if (parent && parent !== dir) {
          dir = parent;
          continue;
        }
      }
      break;
    }
    return dir;
  }
}
