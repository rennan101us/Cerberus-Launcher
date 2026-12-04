import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gamesSublevel, levelKeys } from "@main/level";
import { updateGameRecord } from "@main/services/game-record-updater";
import { AppLogHub } from "@main/services/app-log-hub";
import { ControllerProfileService } from "@main/services/controllers/controller-profile-service";
import { NxPathsService } from "../nx-paths";
import { NxRuntimeConfigServiceLayer6 } from "./nx-runtime-config-layer-6";
import { execFileAsync } from "./nx-runtime-config-shared";

export class NxRuntimeConfigServiceLayer7 extends NxRuntimeConfigServiceLayer6 {
  public static async isGameICloudSyncEnabled(
    titleId: string
  ): Promise<boolean> {
    if (!NxPathsService.isICloudDriveAvailable()) return false;
    const up = titleId.toUpperCase();
    const cloudSaveDir = path.join(
      NxPathsService.getICloudRootDirectory(),
      up,
      "save"
    );
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const candidateEnvFiles = Array.from(
      new Set([
        path.join(this.getCanonicalMacNxNativeDataDir(), up, "env.txt"),
        path.join(appSupport, up, "env.txt"),
        path.join(
          NxPathsService.getDefaultAppSupportDirectory(),
          up,
          "env.txt"
        ),
      ])
    );

    let sawAnyEnv = false;
    for (const envFile of candidateEnvFiles) {
      if (!fs.existsSync(envFile)) continue;
      sawAnyEnv = true;
      const content = fs.readFileSync(envFile, "utf8");
      if (content.includes("DM_SAVE_SYNC=") && content.includes("CloudDocs")) {
        return true;
      }
    }
    if (sawAnyEnv) return false;
    return fs.existsSync(cloudSaveDir);
  }

  public static async launchSwitchGame(
    shop: "switch1" | "switch2",
    objectId: string
  ): Promise<{ ok: boolean; pid?: number | null; error?: string }> {
    const gameKey = levelKeys.game(shop, objectId);
    const game = await gamesSublevel.get(gameKey).catch(() => null);
    const appPath = game?.switchPortedAppPath || game?.executablePath;
    if (
      !appPath ||
      !appPath.toLowerCase().endsWith(".app") ||
      !fs.existsSync(appPath)
    ) {
      return {
        ok: false,
        error: "Jogo ainda não portado. Clique em 'Portar Jogo' primeiro.",
      };
    }

    const config = await this.loadRuntimeConfig(shop, objectId);
    await this.saveRuntimeConfig(shop, objectId, config);

    this.prepareAppBundleForLaunch(appPath);

    const titleId = (game?.switchTitleId || objectId).toUpperCase();
    const isSwitch2 =
      shop === "switch2" ||
      game?.switchGeneration === "switch2" ||
      titleId.startsWith("0400");
    const isOot = this.isOotGame(titleId, game?.title);
    const hw = NxPathsService.getHardwareInfo();
    const overlayString = await this.buildRomfsOverlayString(titleId, appPath);
    const icloudActive = await this.isGameICloudSyncEnabled(titleId);

    const canonicalDataDir = this.getCanonicalMacNxNativeDataDir();
    const canonicalGameDir = path.join(canonicalDataDir, titleId);
    const localSaveDir = path.join(canonicalGameDir, "save");
    const psoArchiveDir = path.join(canonicalGameDir, "pso_archive");
    const tempDir = path.join(canonicalGameDir, "temp");
    fs.mkdirSync(localSaveDir, { recursive: true });
    fs.mkdirSync(psoArchiveDir, { recursive: true });
    fs.mkdirSync(tempDir, { recursive: true });

    const appSupportDir = await NxPathsService.getAppSupportDirectory();
    if (appSupportDir !== canonicalDataDir) {
      const legacySaveDir = path.join(appSupportDir, titleId, "save");
      try {
        if (
          fs.existsSync(legacySaveDir) &&
          fs.readdirSync(localSaveDir).length === 0
        ) {
          fs.cpSync(legacySaveDir, localSaveDir, {
            recursive: true,
            force: false,
          });
        }
      } catch {
        // non-fatal
      }
    }

    if (icloudActive) {
      const cloudSaveDir = path.join(
        NxPathsService.getICloudRootDirectory(),
        titleId,
        "save"
      );
      try {
        if (
          fs.existsSync(cloudSaveDir) &&
          fs.readdirSync(localSaveDir).length === 0
        ) {
          fs.cpSync(cloudSaveDir, localSaveDir, {
            recursive: true,
            force: false,
          });
        }
      } catch {
        // non-fatal
      }
    }

    const logsDir = this.getCanonicalMacNxNativeLogsDir();
    fs.mkdirSync(logsDir, { recursive: true });

    const controllerState = await ControllerProfileService.getState();
    const prof = ControllerProfileService.resolveProfileForSlot(
      controllerState,
      0,
      {
        controllerProfileId: config.controllerProfileId,
        playerProfileIds: config.playerProfileIds,
      }
    );

    const bundleMappingPath = path.join(
      appPath,
      "Contents",
      "Resources",
      "dm",
      "input_mapping.json"
    );

    const launchEnv = this.buildSwitchLaunchEnv({
      titleId,
      appPath,
      isSwitch2,
      isOot,
      supports120Hz: hw.supports120Hz,
      config,
      profile: prof,
      canonicalDataDir,
      appSupportDir,
      logsDir,
      tmpDir: os.tmpdir(),
      overlayString,
      bundleMappingPath: fs.existsSync(bundleMappingPath)
        ? bundleMappingPath
        : null,
      icloudSyncRoot: icloudActive
        ? NxPathsService.getICloudRootDirectory()
        : null,
    });

    const gameLogPath = path.join(logsDir, `${titleId}.log`);
    AppLogHub.info(
      "nxnative",
      `Env de inicialização (${titleId}): DM_SAVE="${launchEnv.DM_SAVE}", DM_PSO_ARCHIVE="${launchEnv.DM_PSO_ARCHIVE}", TMPDIR="${launchEnv.TMPDIR}", DM_OPMODE=${launchEnv.DM_OPMODE}, DM_FPS_TARGET=${launchEnv.DM_FPS_TARGET}${launchEnv.DM_SAVE_SYNC ? `, DM_SAVE_SYNC="${launchEnv.DM_SAVE_SYNC}"` : ""}, log="${gameLogPath}"`
    );

    AppLogHub.step(
      "nxnative",
      `Iniciando jogo Switch "${game?.title || objectId}" via LaunchServices (${appPath})`
    );

    const openArgs = [
      "-a",
      appPath,
      ...Object.entries(launchEnv).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
    ];

    try {
      await execFileAsync("/usr/bin/open", openArgs, { timeout: 10_000 });
    } catch (error) {
      const errObj = error as { stderr?: string; message?: string };
      const message =
        errObj?.stderr?.trim() ||
        errObj?.message ||
        "Falha ao abrir o aplicativo via LaunchServices.";
      AppLogHub.error(
        "nxnative",
        `Falha ao iniciar "${game?.title || objectId}": ${message}`
      );
      return { ok: false, error: message };
    }

    const trackingExecutablePaths = [
      path.join(appPath, "Contents", "MacOS", "nxnative"),
      path.join(appPath, "Contents", "MacOS", "dmhost"),
    ].filter((bin) => fs.existsSync(bin));

    const pid = await this.probeRunningAppPid(appPath);

    await updateGameRecord(gameKey, (curr) => ({
      ...curr,
      lastTimePlayed: new Date(),
      ...(trackingExecutablePaths.length > 0
        ? { trackingExecutablePaths }
        : {}),
    }));

    AppLogHub.success(
      "nxnative",
      `Jogo Switch "${game?.title || objectId}" iniciado${pid ? ` (PID ${pid})` : ""}.`
    );

    return { ok: true, pid };
  }

  protected static derivePresetKey(): Buffer {
    const ikm = Buffer.from("NxNative_NxN_Preset_Secret_Key_2026", "utf8");
    const salt = Buffer.from("NxNative_Preset_v1_Salt", "utf8");
    const info = Buffer.from("NxNative_Preset_Payload_AES256GCM", "utf8");
    return Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, 32));
  }
}
