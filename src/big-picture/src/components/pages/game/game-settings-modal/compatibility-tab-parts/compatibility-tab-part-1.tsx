import type { LibraryGame } from "@types";

export const GAME_COMPATIBILITY_SETTINGS_PRIMARY_CONTROL_ID =
  "game-compatibility-settings-primary-control";

export const GAME_COMPATIBILITY_SETTINGS_WINE_SELECT_ID =
  "game-compatibility-settings-wine-select";

export const GAME_COMPATIBILITY_SETTINGS_WINE_CLEAR_ID =
  "game-compatibility-settings-wine-clear";

export const GAME_COMPATIBILITY_SETTINGS_PROTON_AUTO_ID =
  "game-compatibility-settings-proton-auto";

export function getProtonOptionFocusId(path: string) {
  return `game-compatibility-settings-proton-${path.replaceAll(/[^a-z0-9_-]/gi, "-").toLowerCase()}`;
}

export const GAME_COMPATIBILITY_SETTINGS_GAMEMODE_ID =
  "game-compatibility-settings-gamemode";

export const GAME_COMPATIBILITY_SETTINGS_MANGOHUD_ID =
  "game-compatibility-settings-mangohud";

export interface GameCompatibilitySettingsProps {
  game: LibraryGame;
}

export interface ProtonOption {
  focusId: string;
  value: string;
  title: string;
  description: string;
}

export type ElectronCompatibilityBridge = Pick<
  Electron,
  | "getInstalledProtonVersions"
  | "isGamemodeAvailable"
  | "isMangohudAvailable"
  | "isWinetricksAvailable"
  | "openGameWinetricks"
  | "getDefaultWinePrefixSelectionPath"
  | "selectGameWinePrefix"
  | "selectGameProtonPath"
  | "toggleGameGamemode"
  | "toggleGameMangohud"
>;
