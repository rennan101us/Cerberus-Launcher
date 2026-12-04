import fs from "node:fs";
import path from "node:path";
import { registerEvent } from "../register-event";
import {
  CrossOverProvisioner,
  CrossOverDetector,
  CrossOverRunner,
  DEFAULT_BOTTLE_NAME,
  BloodWineRuntimeService,
} from "@main/services/crossover";
import { CerberusPathsService } from "@main/services/cerberus-paths";
import { db, levelKeys } from "@main/level";
import { WindowManager } from "@main/services";
import type {
  BloodWineRuntimeMode,
  CrossOverProvisionProgress,
  RedWineBottleConfig,
  UserPreferences,
} from "@types";

const resetCrossOverTrial = async () => {
  return await CrossOverProvisioner.resetRW();
};

const resetRW = async () => {
  return await CrossOverProvisioner.resetRW();
};

const createCrossOverBottle = async (
  _event: Electron.IpcMainInvokeEvent,
  bottleName: string
) => {
  const bottleDir = await CrossOverProvisioner.ensureBottle(bottleName);
  return { bottleDir };
};

const installCrossOverDemo = async () => {
  const onProgress = (progress: CrossOverProvisionProgress) => {
    WindowManager.sendToAppWindows("on-crossover-provision-progress", progress);
  };

  try {
    const appPath =
      await CrossOverProvisioner.downloadAndInstallCrossOver(onProgress);
    const status = await CrossOverDetector.getStatus(true);
    return { success: true, appPath, status };
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Failed to install Red Wine";
    onProgress({
      phase: "error",
      progress: 0,
      error: errorMessage,
    });
    return { success: false, error: errorMessage };
  }
};

const getHeadBottleDependenciesStatus = async () => {
  return await CrossOverProvisioner.getHeadBottleDependenciesStatus();
};

const provisionHeadBottleDependencies = async () => {
  const onProgress = (progress: CrossOverProvisionProgress) => {
    WindowManager.sendToAppWindows("on-crossover-provision-progress", progress);
  };

  try {
    const dependencies =
      await CrossOverProvisioner.provisionHeadBottleDependencies(onProgress);
    const status = await CrossOverDetector.getStatus(true);
    return { success: true, status, dependencies };
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : "Failed to provision Cerberus Bottle dependencies";
    onProgress({
      phase: "error",
      progress: 0,
      error: errorMessage,
    });
    return { success: false, error: errorMessage };
  }
};

const getMacHardwareSpecs = async () => {
  return await CrossOverDetector.getMacHardwareSpecs();
};

registerEvent("resetCrossOverTrial", resetCrossOverTrial);
registerEvent("resetRW", resetRW);
registerEvent("createCrossOverBottle", createCrossOverBottle);
registerEvent("installCrossOverDemo", installCrossOverDemo);
registerEvent(
  "getHeadBottleDependenciesStatus",
  getHeadBottleDependenciesStatus
);
registerEvent(
  "provisionHeadBottleDependencies",
  provisionHeadBottleDependencies
);
registerEvent("getMacHardwareSpecs", getMacHardwareSpecs);

registerEvent(
  "launchRedWineControlPanelTool",
  async (
    _event: Electron.IpcMainInvokeEvent,
    tool: "winecfg" | "joy" | "reboot" | "taskmgr" | "inetcpl"
  ) => CrossOverRunner.launchControlPanelTool(tool)
);

registerEvent(
  "getRedWineBottleConfig",
  async (_event: Electron.IpcMainInvokeEvent, bottleName?: string) =>
    CrossOverProvisioner.getBottleConfig(bottleName)
);

registerEvent(
  "saveRedWineBottleConfig",
  async (
    _event: Electron.IpcMainInvokeEvent,
    config: Partial<RedWineBottleConfig>,
    bottleName?: string
  ) => CrossOverProvisioner.saveBottleConfig(config, bottleName)
);

registerEvent(
  "setCustomCrossOverAppPath",
  async (_event: Electron.IpcMainInvokeEvent, appPath: string | null) => {
    try {
      const trimmed = appPath?.trim() || null;
      CrossOverDetector.setCustomAppPath(trimmed);
      const prefs = await db
        .get<string, UserPreferences | null>(levelKeys.userPreferences, {
          valueEncoding: "json",
        })
        .catch(() => null);
      await db.put<string, UserPreferences>(
        levelKeys.userPreferences,
        { ...(prefs ?? {}), customCrossOverAppPath: trimmed },
        { valueEncoding: "json" }
      );
      const status = await CrossOverDetector.getStatus(true);
      return { success: true, status };
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Falha ao configurar caminho do CrossOver",
      };
    }
  }
);

registerEvent("migrateExistingCrossOverBottlesToCerberusBottle", async () => {
  try {
    await CrossOverProvisioner.migrateLegacyBottlesToHeadBottle();
    await CrossOverProvisioner.ensureBottle(DEFAULT_BOTTLE_NAME);
    return { success: true, bottleName: DEFAULT_BOTTLE_NAME };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Falha ao migrar bottles para Cerberus Bottle",
    };
  }
});

registerEvent("cerberusPurgeUnifiedDataDir", async () => {
  try {
    const cacheRoot = await CerberusPathsService.getCacheRoot();
    if (!cacheRoot || cacheRoot === "/" || cacheRoot === path.parse(cacheRoot).root) {
      return { success: false, error: "Caminho inválido para limpeza." };
    }
    if (fs.existsSync(cacheRoot)) {
      const entries = await fs.promises.readdir(cacheRoot);
      for (const entry of entries) {
        await fs.promises.rm(path.join(cacheRoot, entry), {
          recursive: true,
          force: true,
        });
      }
    }
    return { success: true, path: cacheRoot };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Falha ao excluir dados da pasta da Cerberus",
    };
  }
});

registerEvent(
  "cerberusEnsureMacNativeGamesDir",
  async (_event: Electron.IpcMainInvokeEvent, customRoot?: string | null) => {
    try {
      const root = customRoot?.trim()
        ? path.resolve(customRoot.trim())
        : await CerberusPathsService.getCacheRoot();
      const macGamesDir = path.join(root, "MacOS_Games");
      await fs.promises.mkdir(macGamesDir, { recursive: true });
      return { success: true, path: macGamesDir };
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Falha ao criar pasta de jogos macOS",
      };
    }
  }
);

registerEvent("getBloodWineRuntimeStatus", async () => {
  return await BloodWineRuntimeService.getStatus();
});

registerEvent(
  "setMacRuntimeMode",
  async (_event: Electron.IpcMainInvokeEvent, mode: BloodWineRuntimeMode) => {
    BloodWineRuntimeService.setRuntimeMode(mode);
    const status = await BloodWineRuntimeService.getStatus();
    return { success: true, status };
  }
);

registerEvent("installBloodWineStandalone", async () => {
  const onProgress = (progress: CrossOverProvisionProgress) => {
    WindowManager.sendToAppWindows("on-crossover-provision-progress", progress);
  };
  try {
    const status =
      await BloodWineRuntimeService.installBloodWineStandalone(onProgress);
    await CrossOverProvisioner.applyRecommendedWineLibraries().catch(() => {});
    return { success: true, status };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Falha ao instalar BloodWine Standalone";
    onProgress({ phase: "error", progress: 0, error: message });
    return { success: false, error: message };
  }
});

registerEvent(
  "installGptkFromDmg",
  async (
    _event: Electron.IpcMainInvokeEvent,
    dmgPath: string,
    targetCrossOverAppPath?: string | null
  ) => {
    const targetApp =
      targetCrossOverAppPath ?? CrossOverDetector.findCrossOverApp();
    return await BloodWineRuntimeService.installGptkFromDmg(dmgPath, {
      targetCrossOverAppPath: targetApp,
    });
  }
);

registerEvent(
  "applyRecommendedWineLibraries",
  async (_event: Electron.IpcMainInvokeEvent, bottleName?: string) => {
    return await CrossOverProvisioner.applyRecommendedWineLibraries(bottleName);
  }
);
