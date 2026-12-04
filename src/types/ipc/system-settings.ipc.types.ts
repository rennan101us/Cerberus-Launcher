import type * as Electron from "electron";
import type { ICloudGameSaveInfo, SystemPowerAction, AppUpdaterEvent, GameShop, UserPreferences, LibraryGame, Theme, Game, ArtworkAssetType, BluetoothDiagnosticsResult, ControllersState } from "@types";

export interface SystemSettingsElectronApi {
  getPathForFile: (file: File) => string;
  updateCustomGame: (params: {
      shop: GameShop;
      objectId: string;
      title: string;
      iconUrl?: string;
      logoImageUrl?: string;
      libraryHeroImageUrl?: string;
      customCoverImageUrl?: string | null;
      originalIconPath?: string;
      originalLogoPath?: string;
      originalHeroPath?: string;
      customOriginalCoverPath?: string;
    }) => Promise<Game>;
  updateGameCustomAssets: (params: {
      shop: GameShop;
      objectId: string;
      title: string;
      customIconUrl?: string | null;
      customLogoImageUrl?: string | null;
      customHeroImageUrl?: string | null;
      customCoverImageUrl?: string | null;
      customOriginalIconPath?: string | null;
      customOriginalLogoPath?: string | null;
      customOriginalHeroPath?: string | null;
      customOriginalCoverPath?: string | null;
      customArtworkIds?: Partial<Record<ArtworkAssetType, number | null>>;
      clearArtworkTypes?: ArtworkAssetType[];
    }) => Promise<Game>;
  updateExecutablePath: (
      shop: GameShop,
      objectId: string,
      executablePath: string | null
    ) => Promise<void>;
  updateTrackingExecutablePaths: (
      shop: GameShop,
      objectId: string,
      trackingExecutablePaths: string[]
    ) => Promise<void>;
  updateLaunchOptions: (
      shop: GameShop,
      objectId: string,
      launchOptions: string | null
    ) => Promise<void>;
  verifyExecutablePathInUse: (executablePath: string) => Promise<Game>;
  openGameInstallerPath: (shop: GameShop, objectId: string) => Promise<void>;
  openGameExecutablePath: (shop: GameShop, objectId: string) => Promise<void>;
  getGameSaveFolder: (
      shop: GameShop,
      objectId: string
    ) => Promise<string | null>;
  openGameSaveFolder: (
      shop: GameShop,
      objectId: string,
      saveFolderPath: string
    ) => Promise<boolean>;
  updateClassicsDisc: (
      shop: GameShop,
      objectId: string,
      patch: {
        selectedDiscPath?: string | null;
        dontAskDiscSelection?: boolean;
        platform?: string | null;
        addDisc?: {
          path: string;
          label: string;
          fileName: string;
          isExecutable?: boolean;
        };
        removeDiscPath?: string;
      }
    ) => Promise<LibraryGame>;
  deleteGameFolder: (
      shop: GameShop,
      objectId: string,
      options?: { deleteSourceArchive?: boolean; keepEpicUpdateFiles?: boolean }
    ) => Promise<unknown>;
  getUserPreferences: () => Promise<UserPreferences | null>;
  updateUserPreferences: (
      preferences: Partial<UserPreferences>
    ) => Promise<void>;
  toggleTheme: () => Promise<boolean>;
  getThemeMode: () => Promise<{
      shouldUseDarkColors: boolean;
      themeSource: "system" | "light" | "dark";
    }>;
  onUserPreferencesUpdated: (
      cb: (preferences: UserPreferences | null) => void
    ) => () => void;
  checkFolderWritePermission: (path: string) => Promise<boolean>;
  selectGameBackupPath: (
      shop: GameShop,
      objectId: string,
      backupPath: string | null
    ) => Promise<void>;
  clipboard: {
      writeText: (text: string) => Promise<void>;
    };
  openFolder: (folderPath: string) => Promise<string>;
  showOpenDialog: (
      options: Omit<Electron.OpenDialogOptions, "filters"> & { filters?: ReadonlyArray<{ name: string; extensions: readonly string[] }> }
    ) => Promise<Electron.OpenDialogReturnValue>;
  getPathInfo: (path: string) => Promise<FileExplorerPathInfo>;
  showItemInFolder: (path: string) => Promise<void>;
  checkHomebrewFolderExists: () => Promise<boolean>;
  hasNativeWindowDecorations: boolean;
  onAutoUpdaterEvent: (
      cb: (event: AppUpdaterEvent) => void
    ) => () => void;
  checkForUpdates: () => Promise<boolean>;
  restartAndInstallUpdate: () => Promise<void>;
  onAccountUpdated: (cb: () => void) => () => void;
  addCustomTheme: (theme: Theme) => Promise<void>;
  getAllCustomThemes: () => Promise<Theme[]>;
  deleteAllCustomThemes: () => Promise<void>;
  deleteCustomTheme: (themeId: string) => Promise<void>;
  updateCustomTheme: (themeId: string, code: string) => Promise<void>;
  getCustomThemeById: (themeId: string) => Promise<Theme | null>;
  getActiveCustomTheme: () => Promise<Theme | null>;
  toggleCustomTheme: (themeId: string, isActive: boolean) => Promise<void>;
  getThemeSoundPath: (themeId: string) => Promise<string | null>;
  getThemeSoundDataUrl: (themeId: string) => Promise<string | null>;
  openEditorWindow: (themeId: string) => Promise<void>;
  onCustomThemeUpdated: (cb: () => void) => () => void;
  closeEditorWindow: (themeId?: string) => Promise<void>;
  showGameLauncherWindow: () => Promise<void>;
  closeGameLauncherWindow: () => Promise<void>;
  openMainWindow: () => Promise<void>;
  isMainWindowOpen: () => Promise<boolean>;
  minimizeMainWindow: () => Promise<void>;
  toggleMaximizeMainWindow: () => Promise<void>;
  closeMainWindow: () => Promise<void>;
  isMainWindowMaximized: () => Promise<boolean>;
  onWindowMaximizeChange: (cb: (isMaximized: boolean) => void) => () => void;
  executeSystemPowerAction: (action: SystemPowerAction) => Promise<void>;
  showToastInMainWindow: (toast: MainWindowToast) => Promise<boolean>;
  openGameInMainWindow: (gamePath: string) => Promise<void>;
  controllersGetState: () => Promise<ControllersState>;
  controllersExportMappings: () => Promise<boolean>;
  controllersResetBluetoothDaemon: () => Promise<{
      success: boolean;
      message: string;
    }>;
  controllersGetBluetoothDiagnostics: () => Promise<BluetoothDiagnosticsResult>;
  icloudSetCustomSavePath: (
      shop: GameShop,
      objectId: string,
      customPath: string | null
    ) => Promise<ICloudGameSaveInfo>;
  icloudOpenSaveFolder: (
      shop: GameShop,
      objectId: string
    ) => Promise<{ ok: boolean }>;
  storesUpdateGeForceNowSettings: (
      partial: Partial<import("@types").GeForceNowSettings>
    ) => Promise<import("@types").GeForceNowSettings>;
  storesFocusStreamWindow: (gameKey?: string) => Promise<void>;
  onStoreAccountsUpdated: (cb: () => void) => () => void;
  checkGameUpdates: () => Promise<
      Array<{
        gameId: string;
        title: string;
        installedVersion: string | null;
        latestAvailableVersion: string;
        updateSourceUrl: string;
      }>
    >;
  rollbackGameUpdate: (gameId: string) => Promise<boolean>;
  cleanupGameUpdateBackup: (gameId: string) => Promise<boolean>;
  onPrepareGameTaskUpdated: (callback: (task: import("@types").PrepareGameTaskView) => void) => () => void;
  updateAgentConfig: (
      newConfig: Partial<import("@types").CerberusAgentConfig>
    ) => Promise<import("@types").CerberusAgentConfig>;
  onAgentSessionUpdated?: (
      callback: (snapshot: import("@types").CerberusSessionSnapshot) => void
    ) => () => void;
  onAgentConfigUpdated?: (
      callback: (config: import("@types").CerberusAgentConfig) => void
    ) => () => void;
  updateSoundwaveState?: (
      payload: import("@types").CerberusSoundwaveStatePayload
    ) => Promise<boolean>;
}
