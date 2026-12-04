import { type SkuRegion } from "@renderer/helpers";
import type { LibraryGame, ShortcutLocation } from "@types";
import { type FileFilter } from "../../../../common";

export const GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID =
  "game-launch-settings-primary-control";

export const GAME_LAUNCH_SETTINGS_OPTIONS_INPUT_ID =
  "game-launch-settings-options-input";

export const GAME_LAUNCH_SETTINGS_OPTIONS_CLEAR_ID =
  "game-launch-settings-options-clear";

export const GAME_LAUNCH_SETTINGS_SHORTCUT_DESKTOP_ID =
  "game-launch-settings-shortcut-desktop";

export const GAME_LAUNCH_SETTINGS_SHORTCUT_STEAM_ID =
  "game-launch-settings-shortcut-steam";

export const GAME_LAUNCH_SETTINGS_SHORTCUT_START_MENU_ID =
  "game-launch-settings-shortcut-start-menu";

export const GAME_LAUNCH_SETTINGS_ADD_DISC_FILE_ID =
  "game-launch-settings-add-disc-file";

export const GAME_LAUNCH_SETTINGS_ADD_DISC_EXECUTABLE_ID =
  "game-launch-settings-add-disc-executable";

export const GAME_LAUNCH_SETTINGS_EMPTY_ADD_EXECUTABLE_ID =
  "game-launch-settings-empty-add-executable";

export const GAME_LAUNCH_SETTINGS_DONT_ASK_DISC_ID =
  "game-launch-settings-dont-ask-disc";

export const GAME_LAUNCH_SETTINGS_EXEC_PATH_SELECT_ID =
  "game-launch-settings-exec-path-select";

export const GAME_LAUNCH_SETTINGS_EXEC_PATH_CLEAR_ID =
  "game-launch-settings-exec-path-clear";

export const GAME_LAUNCH_SETTINGS_HYDRA_PLAYTIME_ID =
  "game-launch-settings-hydra-playtime";

export const REGION_LABELS: Record<SkuRegion, string> = {
  US: "United States",
  EU: "Europe",
  JP: "Japan",
  KR: "Korea",
  ASIA: "Asia",
};

export interface GameLaunchSettingsProps {
  game: LibraryGame;
  launchOptions: string;
  creatingSteamShortcut: boolean;
  steamShortcutExists: boolean;
  shouldShowCreateStartMenuShortcut: boolean;
  execPickerInitialPath: string;
  execPickerFilters: FileFilter[];
  discPickerFilters: FileFilter[];
  isNonSteamExecutable: boolean;
  onProcessExecPath: (path: string) => Promise<void>;
  onClearExecutablePath: () => Promise<void>;
  onChangeLaunchOptions: (value: string) => void;
  onBlurLaunchOptions: () => void;
  onClearLaunchOptions: () => void;
  onCreateShortcut: (location: ShortcutLocation) => Promise<void>;
  onCreateSteamShortcut: () => Promise<void>;
  onDeleteSteamShortcut: () => Promise<void>;
  onSelectDisc: (path: string) => Promise<void>;
  onToggleDontAskDiscSelection: (checked: boolean) => Promise<void>;
  onProcessDiscPath: (path: string) => Promise<void>;
  onProcessDiscExecutablePath: (path: string) => Promise<void>;
  onRemoveSelectedDisc: () => Promise<void>;
  onRemoveAllDiscs: () => Promise<void>;
  onUninstallPort: (slug: string) => Promise<void>;
  onToggleHydraPlaytimeEnabled: (enabled: boolean) => Promise<void>;
}

export interface LaunchboxDiscsSectionProps {
  discs: LibraryGame["discs"];
  selectedDisc: NonNullable<LibraryGame["discs"]>[number] | null;
  dontAskDiscSelection: LibraryGame["dontAskDiscSelection"];
  onSelectDisc: (path: string) => Promise<void>;
  onAddDiscFile: () => void;
  onAddExecutableFile: () => void;
  onRemoveSelectedDisc: () => Promise<void>;
  onRemoveAllDiscs: () => Promise<void>;
  onUninstallPort: (slug: string) => Promise<void>;
  onToggleDontAskDiscSelection: (checked: boolean) => Promise<void>;
}
