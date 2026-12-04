import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { NxGameRuntimeConfig } from "@types";
import { NxRuntimeConfigServiceLayer5 } from "./nx-runtime-config-layer-5";
import { execFileAsync } from "./nx-runtime-config-shared";

export class NxRuntimeConfigServiceLayer6 extends NxRuntimeConfigServiceLayer5 {
  protected static prepareAppBundleForLaunch(appPath: string): void {
    try {
      execFileSync("/usr/bin/xattr", ["-d", "com.apple.quarantine", appPath], {
        timeout: 2000,
      });
    } catch {
      // attribute may not exist
    }

    const macosDir = path.join(appPath, "Contents", "MacOS");
    if (fs.existsSync(macosDir)) {
      try {
        execFileSync("/usr/bin/xattr", ["-cr", macosDir], { timeout: 2000 });
      } catch {
        // non-fatal
      }

      try {
        for (const entry of fs.readdirSync(macosDir)) {
          const binPath = path.join(macosDir, entry);
          const stat = fs.statSync(binPath);
          if (!stat.isFile()) continue;
          try {
            fs.chmodSync(binPath, 0o755);
          } catch {
            // ignore
          }
          try {
            execFileSync(
              "/usr/bin/codesign",
              ["--force", "--sign", "-", binPath],
              { timeout: 2000 }
            );
          } catch {
            // non-fatal
          }
        }
      } catch {
        // non-fatal
      }
    }

    // Remove stale bundle-level _CodeSignature after updating Info.plist/env.txt/input_mapping.json
    const codeSigDir = path.join(appPath, "Contents", "_CodeSignature");
    if (fs.existsSync(codeSigDir)) {
      try {
        fs.rmSync(codeSigDir, { recursive: true, force: true });
      } catch {
        // non-fatal
      }
    }
  }

  protected static async probeRunningAppPid(
    appPath: string
  ): Promise<number | null> {
    const pattern = path.join(appPath, "Contents", "MacOS") + "/";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { stdout } = await execFileAsync(
          "/usr/bin/pgrep",
          ["-f", pattern],
          { timeout: 1500 }
        );
        const firstPid = stdout
          .split(/\r?\n/)
          .map((line) => Number.parseInt(line.trim(), 10))
          .find((pid) => Number.isFinite(pid) && pid > 0);
        if (firstPid) return firstPid;
      } catch {
        // process may still be spawning
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    return null;
  }

  public static buildSwitchLaunchEnv(options: {
    titleId: string;
    appPath: string;
    isSwitch2: boolean;
    isOot: boolean;
    supports120Hz: boolean;
    config: NxGameRuntimeConfig;
    profile: {
      enableRumble: boolean;
      rumbleStrength: number;
      rumbleFloorBoost: boolean;
      mouseSensitivity: number;
      mouseInvertX: boolean;
      mouseInvertY: boolean;
      mouseRightStickMode: string;
      mouseSwitch2Enabled: boolean;
      mouseSwitch2PointerSpeed: number;
      mouseSwitch2LockCursor: boolean;
      mouseSwitch2PrimaryButton: string;
      mouseSwitch2Side: string;
      mouseSwitch2InvertY: boolean;
      mouseAsRightStick: boolean;
      keyboardBindings?: Record<string, string>;
      mouseBindings?: Record<string, string>;
    };
    canonicalDataDir: string;
    appSupportDir: string;
    logsDir: string;
    tmpDir?: string;
    overlayString?: string | null;
    bundleMappingPath?: string | null;
    icloudSyncRoot?: string | null;
    hostEnv?: {
      HOME?: string;
      USER?: string;
      PATH?: string;
    };
  }): Record<string, string> {
    const upTitleId = options.titleId.toUpperCase();
    const canonicalGameDir = path.join(options.canonicalDataDir, upTitleId);
    const localSaveDir = path.join(canonicalGameDir, "save");
    const psoArchiveDir = path.join(canonicalGameDir, "pso_archive");
    const psoUserFile = path.join(canonicalGameDir, "pso_user.tsv");

    const systemTmp = os.tmpdir();
    const requestedTmp = options.tmpDir?.trim() || "";
    const safeTmpDir =
      !requestedTmp || requestedTmp.startsWith("/Volumes/")
        ? systemTmp.startsWith("/Volumes/")
          ? "/tmp"
          : systemTmp
        : requestedTmp;

    const envVars = this.buildEnvEntries(options.config, {
      titleId: upTitleId,
      appPath: options.appPath,
      isOot: options.isOot,
      supports120Hz: options.supports120Hz,
      overlayString: options.overlayString,
      savePath: localSaveDir,
      saveSyncPath: options.icloudSyncRoot || undefined,
    });

    const prof = options.profile;
    const launchEnv: Record<string, string> = {
      ...envVars,
      HOME: options.hostEnv?.HOME || process.env.HOME || os.homedir(),
      USER:
        options.hostEnv?.USER ||
        process.env.USER ||
        (() => {
          try {
            return os.userInfo().username;
          } catch {
            return "user";
          }
        })(),
      PATH:
        options.hostEnv?.PATH ||
        process.env.PATH ||
        "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
      NXNATIVE_DATA_DIR: options.appSupportDir,
      NXNATIVE_LOGS_DIR: options.logsDir,
      DM_SAVE: localSaveDir,
      DM_PSO_ARCHIVE: psoArchiveDir,
      DM_PSO_USER: psoUserFile,
      TMPDIR: safeTmpDir,
      DM_LAUNCHER: "0",
      DM_RUMBLE: prof.enableRumble ? "1" : "0",
      DM_RUMBLE_GAIN: prof.rumbleStrength.toFixed(2),
      DM_RUMBLE_FLOOR: prof.rumbleFloorBoost ? "0.22" : "0.0",
      DM_MOUSE_SENSITIVITY: prof.mouseSensitivity.toFixed(2),
      DM_MOUSE_INVERT_X: prof.mouseInvertX ? "1" : "0",
      DM_MOUSE_INVERT_Y: prof.mouseInvertY ? "1" : "0",
      DM_MOUSE_MODE: prof.mouseRightStickMode,
    };

    if (options.bundleMappingPath) {
      launchEnv.DM_INPUT_MAPPING = options.bundleMappingPath;
    }
    if (!options.config.enableGamepadProfile) {
      launchEnv.DM_DISABLE_GAMEPAD_REMAP = "1";
    }

    const leftMouseBtn =
      prof.keyboardBindings?.["1000"] || prof.mouseBindings?.left;
    const middleMouseBtn =
      prof.keyboardBindings?.["1001"] || prof.mouseBindings?.middle;
    const rightMouseBtn =
      prof.keyboardBindings?.["1002"] || prof.mouseBindings?.right;
    if (leftMouseBtn) {
      launchEnv.DM_MOUSE_BTN_LEFT = leftMouseBtn;
    }
    if (middleMouseBtn) {
      launchEnv.DM_MOUSE_BTN_MIDDLE = middleMouseBtn;
    }
    if (rightMouseBtn) {
      launchEnv.DM_MOUSE_BTN_RIGHT = rightMouseBtn;
    }

    if (options.isSwitch2) {
      launchEnv.DM_SWITCH2_MOUSE = prof.mouseSwitch2Enabled ? "1" : "0";
      launchEnv.DM_SWITCH2_MOUSE_SPEED =
        prof.mouseSwitch2PointerSpeed.toFixed(2);
      launchEnv.DM_SWITCH2_LOCK_CURSOR = prof.mouseSwitch2LockCursor
        ? "1"
        : "0";
      launchEnv.DM_SWITCH2_SWAP_BTNS =
        prof.mouseSwitch2PrimaryButton === "right" ? "1" : "0";
      launchEnv.DM_SWITCH2_SIDE = prof.mouseSwitch2Side;
      launchEnv.DM_SWITCH2_INVERT_Y = prof.mouseSwitch2InvertY ? "1" : "0";
      launchEnv.DM_MOUSE_RIGHT_STICK =
        !prof.mouseSwitch2Enabled && prof.mouseAsRightStick ? "1" : "0";
    } else {
      launchEnv.DM_SWITCH2_MOUSE = "0";
      launchEnv.DM_MOUSE_RIGHT_STICK = prof.mouseAsRightStick ? "1" : "0";
    }

    return launchEnv;
  }
}
