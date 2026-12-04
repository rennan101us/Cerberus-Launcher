import { ipcRenderer } from "electron";
import type { GameShop, CrossOverStatus, MacOSCompatibilityOptions, CrossOverProvisionProgress, CrossOverToolWithStatus, CrossOverToolDownloadProgress, HeadBottleDependenciesStatus, MacCompatibilityReport, MacHardwareSpecs } from "@types";

export const crossoverMacApi = {
  isWinetricksAvailable: () => ipcRenderer.invoke("isWinetricksAvailable"),
  selectGameWinePrefix: (
    shop: GameShop,
    objectId: string,
    winePrefixPath: string | null
  ) =>
    ipcRenderer.invoke("selectGameWinePrefix", shop, objectId, winePrefixPath),
  getCrossOverStatus: (forceRefresh = false) =>
    ipcRenderer.invoke(
      "getCrossOverStatus",
      forceRefresh
    ) as Promise<CrossOverStatus>,
  updateCrossOverSettings: (
    shop: GameShop,
    objectId: string,
    options: MacOSCompatibilityOptions
  ) => ipcRenderer.invoke("updateCrossOverSettings", shop, objectId, options),
  resetCrossOverTrial: () =>
    ipcRenderer.invoke("resetCrossOverTrial") as Promise<{
      success: boolean;
      message: string;
    }>,
  createCrossOverBottle: (bottleName: string) =>
    ipcRenderer.invoke("createCrossOverBottle", bottleName) as Promise<{
      bottleDir: string;
    }>,
  installCrossOverDemo: () =>
    ipcRenderer.invoke("installCrossOverDemo") as Promise<{
      success: boolean;
      error?: string;
      appPath?: string;
      status?: CrossOverStatus;
    }>,
  setCustomCrossOverAppPath: (appPath: string | null) =>
    ipcRenderer.invoke("setCustomCrossOverAppPath", appPath) as Promise<{
      success: boolean;
      status?: CrossOverStatus;
      error?: string;
    }>,
  getBloodWineRuntimeStatus: () =>
    ipcRenderer.invoke("getBloodWineRuntimeStatus") as Promise<{
      installed: boolean;
      runtimeRoot: string;
      wineBinaryPath: string | null;
      wineserverBinaryPath: string | null;
      engineVersion: string | null;
      d3dmetalInstalled: boolean;
      d3dmetalVersion: string | null;
      dxmtInstalled: boolean;
      activeMode: "bloodwine_standalone" | "crossover";
      appleGptkUrl: string;
    }>,
  setMacRuntimeMode: (mode: "bloodwine_standalone" | "crossover") =>
    ipcRenderer.invoke("setMacRuntimeMode", mode) as Promise<{
      success: boolean;
      status?: unknown;
    }>,
  installBloodWineStandalone: () =>
    ipcRenderer.invoke("installBloodWineStandalone") as Promise<{
      success: boolean;
      status?: unknown;
      error?: string;
    }>,
  applyRecommendedWineLibraries: (bottleName?: string) =>
    ipcRenderer.invoke("applyRecommendedWineLibraries", bottleName) as Promise<{
      success: boolean;
      bottleDir: string;
    }>,
  migrateExistingCrossOverBottlesToCerberusBottle: () =>
    ipcRenderer.invoke(
      "migrateExistingCrossOverBottlesToCerberusBottle"
    ) as Promise<{
      success: boolean;
      bottleName?: string;
      error?: string;
    }>,
  cerberusEnsureMacNativeGamesDir: (customRoot?: string | null) =>
    ipcRenderer.invoke("cerberusEnsureMacNativeGamesDir", customRoot) as Promise<{
      success: boolean;
      path?: string;
      error?: string;
    }>,
  getHeadBottleDependenciesStatus: () =>
    ipcRenderer.invoke(
      "getHeadBottleDependenciesStatus"
    ) as Promise<HeadBottleDependenciesStatus>,
  provisionHeadBottleDependencies: () =>
    ipcRenderer.invoke("provisionHeadBottleDependencies") as Promise<{
      success: boolean;
      error?: string;
      status?: CrossOverStatus;
      dependencies?: HeadBottleDependenciesStatus;
    }>,
  onCrossOverProvisionProgress: (
    cb: (progress: CrossOverProvisionProgress) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: CrossOverProvisionProgress
    ) => cb(progress);
    ipcRenderer.on("on-crossover-provision-progress", listener);
    return () => {
      ipcRenderer.removeListener("on-crossover-provision-progress", listener);
    };
  },
  getCrossOverTools: () =>
    ipcRenderer.invoke("getCrossOverTools") as Promise<
      CrossOverToolWithStatus[]
    >,
  installCrossOverTool: (toolId: string) =>
    ipcRenderer.invoke("installCrossOverTool", toolId) as Promise<{
      success: boolean;
      error?: string;
    }>,
  launchRedWineControlPanelTool: (
    tool: "winecfg" | "joy" | "reboot" | "taskmgr" | "inetcpl"
  ) =>
    ipcRenderer.invoke("launchRedWineControlPanelTool", tool) as Promise<{
      success: boolean;
      error?: string;
    }>,
  launchCrossOverTool: (toolId: string) =>
    ipcRenderer.invoke("launchCrossOverTool", toolId) as Promise<{
      success: boolean;
      error?: string;
    }>,
  onCrossOverToolProgress: (
    cb: (progress: CrossOverToolDownloadProgress) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: CrossOverToolDownloadProgress
    ) => cb(progress);
    ipcRenderer.on("on-crossover-tool-progress", listener);
    return () => {
      ipcRenderer.removeListener("on-crossover-tool-progress", listener);
    };
  },
  getMacCompatibility: (
    gameTitle: string,
    steamAppId?: string | null,
    forceRefresh = false
  ) =>
    ipcRenderer.invoke(
      "getMacCompatibility",
      gameTitle,
      steamAppId,
      forceRefresh
    ) as Promise<MacCompatibilityReport>,
  getMacHardwareSpecs: () =>
    ipcRenderer.invoke("getMacHardwareSpecs") as Promise<MacHardwareSpecs>,
  openGameWinetricks: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("openGameWinetricks", shop, objectId),
  getDefaultWinePrefixSelectionPath: () =>
    ipcRenderer.invoke("getDefaultWinePrefixSelectionPath"),
  macNativeGetCatalogue: (forceRefresh?: boolean) =>
    ipcRenderer.invoke("macNativeGetCatalogue", forceRefresh),
  macNativeSearchCatalogue: (query: string) =>
    ipcRenderer.invoke("macNativeSearchCatalogue", query),
  macNativeGetDownloadOptions: (objectId: string, fallbackTitle?: string) =>
    ipcRenderer.invoke("macNativeGetDownloadOptions", objectId, fallbackTitle),
  macNativeStartDownload: (params: any) =>
    ipcRenderer.invoke("macNativeStartDownload", params),
  macNativeGetVerticalCover: (title: string, objectId: string) =>
    ipcRenderer.invoke("macNativeGetVerticalCover", title, objectId),
  macNativeGetVerticalCoversBatch: (
    items: Array<{ title: string; objectId: string }>
  ) => ipcRenderer.invoke("macNativeGetVerticalCoversBatch", items),
  getRedWineBottleConfig: (bottleName?: string) =>
    ipcRenderer.invoke("getRedWineBottleConfig", bottleName),
  saveRedWineBottleConfig: (
    config: Partial<import("@types").RedWineBottleConfig>,
    bottleName?: string
  ) => ipcRenderer.invoke("saveRedWineBottleConfig", config, bottleName),
};
