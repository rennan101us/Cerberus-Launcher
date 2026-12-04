import { dialog, shell } from "electron";
import type { NxGamePreset, NxTargetPlatform, UserPreferences } from "@types";
import { registerEvent } from "../../register-event";
import { db, levelKeys } from "@main/level";
import { NxPathsService } from "@main/services/nxnative/nx-paths";
import { NxRuntimeConfigService } from "@main/services/nxnative/nx-runtime-config-service";
import { NxToolchainService } from "@main/services/nxnative/nx-toolchain-service";
import { NxKeyCheckService } from "@main/services/nxnative/nx-keycheck-service";

registerEvent(
  "nxDeletePreset",
  async (_e, titleId: string, presetName: string) =>
    NxRuntimeConfigService.deleteCustomPreset(titleId, presetName)
);

registerEvent(
  "nxExportPresetDialog",
  async (_e, preset: NxGamePreset, gameTitle?: string) => {
    const res = await dialog.showSaveDialog({
      title: "Exportar Preset (.nxn)",
      defaultPath: `${preset.name}.nxn`,
      filters: [{ name: "NxNative Preset", extensions: ["nxn"] }],
    });
    if (res.canceled || !res.filePath) return null;
    return NxRuntimeConfigService.exportPresetToFile(
      preset,
      res.filePath,
      gameTitle
    );
  }
);

registerEvent(
  "nxImportPresetDialog",
  async (_e, titleId: string, gameTitle?: string) => {
    const res = await dialog.showOpenDialog({
      title: "Importar Preset (.nxn)",
      properties: ["openFile"],
      filters: [{ name: "NxNative Preset", extensions: ["nxn"] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return NxRuntimeConfigService.importPresetFromFile(
      titleId,
      res.filePaths[0],
      gameTitle
    );
  }
);

registerEvent(
  "nxListMods",
  async (_e, titleId: string, appPath?: string | null) =>
    NxRuntimeConfigService.discoverMods(titleId, appPath)
);

registerEvent("nxInstallModDialog", async (_e, titleId: string) => {
  const res = await dialog.showOpenDialog({
    title: "Selecionar Mod (.zip ou Pasta)",
    properties: ["openFile", "openDirectory"],
    filters: [{ name: "Mod Archive", extensions: ["zip"] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return NxRuntimeConfigService.installMod(titleId, res.filePaths[0]);
});

registerEvent(
  "nxInstallModFromPath",
  async (_e, titleId: string, sourcePath: string) => {
    if (!sourcePath) return null;
    return NxRuntimeConfigService.installMod(titleId, sourcePath);
  }
);

registerEvent("nxToggleMod", async (_e, titleId: string, folderPath: string) =>
  NxRuntimeConfigService.toggleMod(titleId, folderPath)
);

registerEvent("nxDeleteMod", async (_e, titleId: string, folderPath: string) =>
  NxRuntimeConfigService.deleteMod(titleId, folderPath)
);

registerEvent("nxOpenModsFolder", async (_e, titleId: string) => {
  const dir = await NxRuntimeConfigService.getModsDirectory(titleId);
  await shell.openPath(dir);
});

registerEvent("nxGetGameICloudStatus", async (_e, titleId: string) => ({
  available: NxPathsService.isICloudDriveAvailable(),
  enabled: await NxRuntimeConfigService.isGameICloudSyncEnabled(titleId),
}));

registerEvent(
  "nxSetGameICloudSync",
  async (_e, titleId: string, enabled: boolean, coverImagePath?: string | null) =>
    NxRuntimeConfigService.setGameICloudSync(titleId, enabled, coverImagePath)
);

registerEvent("nxRecoverSaves", async () =>
  NxRuntimeConfigService.recoverNxNativeSaves()
);

registerEvent("nxOpenSaveFolder", async (_e, titleId: string) => {
  const dir = await NxRuntimeConfigService.getSaveDirectory(titleId);
  await shell.openPath(dir);
});

registerEvent("nxCheckPrerequisites", async () =>
  NxToolchainService.checkPrerequisites()
);

registerEvent(
  "nxGetMissingDependenciesForPlatform",
  async (_e, platform: NxTargetPlatform) =>
    NxToolchainService.getMissingForPlatform(platform)
);

registerEvent("nxInstallDependency", async (_e, dependencyId: string) =>
  NxToolchainService.runDependencyAction("install", dependencyId)
);

registerEvent("nxRepairDependency", async (_e, dependencyId: string) =>
  NxToolchainService.runDependencyAction("repair", dependencyId)
);

registerEvent("nxUninstallDependency", async (_e, dependencyId: string) =>
  NxToolchainService.runDependencyAction("uninstall", dependencyId)
);

registerEvent(
  "nxInstallMissingDependencies",
  async (_e, platform?: NxTargetPlatform) =>
    NxToolchainService.installMissingDependencies(platform)
);

registerEvent("nxDetectProdKeys", async () =>
  NxKeyCheckService.resolveProdKeys()
);

registerEvent("nxSelectProdKeysDialog", async () => {
  const res = await dialog.showOpenDialog({
    title: "Selecionar prod.keys",
    properties: ["openFile"],
    filters: [{ name: "Switch Keys", extensions: ["keys"] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return NxKeyCheckService.setProdKeysPath(res.filePaths[0]);
});

registerEvent("nxGetStorageStats", async () =>
  NxToolchainService.getStorageStats()
);

registerEvent("nxCleanBuildCache", async () =>
  NxToolchainService.cleanBuildCache()
);

registerEvent("nxCleanArtworkCache", async () =>
  NxToolchainService.cleanArtworkCache()
);

registerEvent("nxPurgeICloudBackups", async () =>
  NxToolchainService.purgeICloudBackups()
);

registerEvent("nxSetGlobalICloudSync", async (_e, enabled: boolean) => {
  let prefs: UserPreferences = {};
  try {
    prefs = (await db.get<string, UserPreferences>(levelKeys.userPreferences, {
      valueEncoding: "json",
    })) as UserPreferences;
  } catch {
    prefs = {};
  }
  await db.put(
    levelKeys.userPreferences,
    { ...prefs, nxICloudSyncEnabled: enabled },
    { valueEncoding: "json" }
  );
  return enabled;
});
