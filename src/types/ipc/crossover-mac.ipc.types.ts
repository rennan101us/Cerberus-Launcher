import type { MacNativeCatalogueItem, MacNativeDownloadOption, GameShop, CrossOverStatus, MacOSCompatibilityOptions, CrossOverProvisionProgress, CrossOverToolWithStatus, CrossOverToolDownloadProgress, HeadBottleDependenciesStatus, MacCompatibilityReport, MacHardwareSpecs } from "@types";

export interface CrossoverMacElectronApi {
  isWinetricksAvailable: () => Promise<boolean>;
  selectGameWinePrefix: (
      shop: GameShop,
      objectId: string,
      winePrefixPath: string | null
    ) => Promise<void>;
  getCrossOverStatus: (forceRefresh?: boolean) => Promise<CrossOverStatus>;
  updateCrossOverSettings: (
      shop: GameShop,
      objectId: string,
      options: MacOSCompatibilityOptions
    ) => Promise<void>;
  resetCrossOverTrial: () => Promise<{ success: boolean; message: string }>;
  createCrossOverBottle: (
      bottleName: string
    ) => Promise<{ bottleDir: string }>;
  installCrossOverDemo: () => Promise<{
      success: boolean;
      error?: string;
      appPath?: string;
      status?: CrossOverStatus;
    }>;
  setCustomCrossOverAppPath: (appPath: string | null) => Promise<{
      success: boolean;
      status?: CrossOverStatus;
      error?: string;
    }>;
  getBloodWineRuntimeStatus: () => Promise<{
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
    }>;
  setMacRuntimeMode: (mode: "bloodwine_standalone" | "crossover") => Promise<{
      success: boolean;
      status?: unknown;
    }>;
  installBloodWineStandalone: () => Promise<{
      success: boolean;
      status?: unknown;
      error?: string;
    }>;
  applyRecommendedWineLibraries: (bottleName?: string) => Promise<{
      success: boolean;
      bottleDir: string;
    }>;
  migrateExistingCrossOverBottlesToCerberusBottle: () => Promise<{
      success: boolean;
      bottleName?: string;
      error?: string;
    }>;
  cerberusEnsureMacNativeGamesDir: (
      customRoot?: string | null
    ) => Promise<{
      success: boolean;
      path?: string;
      error?: string;
    }>;
  getHeadBottleDependenciesStatus: () => Promise<HeadBottleDependenciesStatus>;
  provisionHeadBottleDependencies: () => Promise<{
      success: boolean;
      error?: string;
      status?: CrossOverStatus;
      dependencies?: HeadBottleDependenciesStatus;
    }>;
  onCrossOverProvisionProgress: (
      cb: (progress: CrossOverProvisionProgress) => void
    ) => () => void;
  getCrossOverTools: () => Promise<CrossOverToolWithStatus[]>;
  installCrossOverTool: (toolId: string) => Promise<{
      success: boolean;
      error?: string;
    }>;
  launchRedWineControlPanelTool: (
      tool: "winecfg" | "joy" | "reboot" | "taskmgr" | "inetcpl"
    ) => Promise<{ success: boolean; error?: string }>;
  launchCrossOverTool: (toolId: string) => Promise<{
      success: boolean;
      error?: string;
    }>;
  onCrossOverToolProgress: (
      cb: (progress: CrossOverToolDownloadProgress) => void
    ) => () => void;
  getMacCompatibility: (
      gameTitle: string,
      steamAppId?: string | null,
      forceRefresh?: boolean
    ) => Promise<MacCompatibilityReport>;
  getMacHardwareSpecs: () => Promise<MacHardwareSpecs>;
  openGameWinetricks: (shop: GameShop, objectId: string) => Promise<boolean>;
  getDefaultWinePrefixSelectionPath: () => Promise<string | null>;
  macNativeGetCatalogue: (forceRefresh?: boolean) => Promise<{
      items: MacNativeCatalogueItem[];
      updatedAt: number;
    }>;
  macNativeSearchCatalogue: (
      query: string
    ) => Promise<MacNativeCatalogueItem[]>;
  macNativeGetDownloadOptions: (
      objectId: string,
      fallbackTitle?: string
    ) => Promise<{
      options: MacNativeDownloadOption[];
      summary: string | null;
    }>;
  macNativeStartDownload: (params: {
      objectId: string;
      title: string;
      option: MacNativeDownloadOption;
      downloadPath?: string;
    }) => Promise<{
      ok: boolean;
      error?: string;
      fallbackBrowser?: boolean;
      url?: string;
    }>;
  macNativeGetVerticalCover: (
      title: string,
      objectId: string
    ) => Promise<string | null>;
  macNativeGetVerticalCoversBatch: (
      items: Array<{ title: string; objectId: string }>
    ) => Promise<Record<string, string>>;
  getRedWineBottleConfig: (
      bottleName?: string
    ) => Promise<import("@types").RedWineBottleConfig>;
  saveRedWineBottleConfig: (
      config: Partial<import("@types").RedWineBottleConfig>,
      bottleName?: string
    ) => Promise<import("@types").RedWineBottleConfig>;
}
