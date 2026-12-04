import type { LibraryGame } from "@types";
import { type GameCustomizationSettingsProps, GAME_CUSTOMIZATION_SETTINGS_PRIMARY_CONTROL_ID } from "../customization-tab";
import { type GameLaunchSettingsProps, GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID } from "../launch-tab";
import { type GameCloudSettingsProps, GAME_CLOUD_SETTINGS_PRIMARY_CONTROL_ID } from "../cloud-tab";
import { GAME_CLOUD_V2_SETTINGS_PRIMARY_CONTROL_ID } from "../cloud-v2-tab";
import { GAME_DOWNLOADS_SETTINGS_PRIMARY_CONTROL_ID } from "../downloads-tab";
import { GAME_DANGER_ZONE_PRIMARY_CONTROL_ID } from "../danger-zone-tab";
import { GAME_COMPATIBILITY_SETTINGS_PRIMARY_CONTROL_ID } from "../compatibility-tab";
import { GAME_SWITCH_SETTINGS_PRIMARY_CONTROL_ID } from "../switch-settings-tab";
import { GAME_ICLOUD_SAVE_PRIMARY_CONTROL_ID } from "../icloud-save-tab";

export type GameSettingsTabId =
  | "switch_settings"
  | "launch"
  | "customization"
  | "hydra_cloud"
  | "hydra_cloud_legacy"
  | "icloud_save"
  | "compatibility"
  | "downloads"
  | "danger_zone";

export const GAME_SETTINGS_TAB_FOCUS_IDS: Record<GameSettingsTabId, string> = {
  switch_settings: GAME_SWITCH_SETTINGS_PRIMARY_CONTROL_ID,
  launch: GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID,
  customization: GAME_CUSTOMIZATION_SETTINGS_PRIMARY_CONTROL_ID,
  hydra_cloud: GAME_CLOUD_V2_SETTINGS_PRIMARY_CONTROL_ID,
  hydra_cloud_legacy: GAME_CLOUD_SETTINGS_PRIMARY_CONTROL_ID,
  icloud_save: GAME_ICLOUD_SAVE_PRIMARY_CONTROL_ID,
  downloads: GAME_DOWNLOADS_SETTINGS_PRIMARY_CONTROL_ID,
  danger_zone: GAME_DANGER_ZONE_PRIMARY_CONTROL_ID,
  compatibility: GAME_COMPATIBILITY_SETTINGS_PRIMARY_CONTROL_ID,
};

export interface GameSettingsModalProps {
  visible: boolean;
  game: LibraryGame;
  removeFilesGame?: LibraryGame;
  launchSettings: GameLaunchSettingsProps;
  customizationSettings: GameCustomizationSettingsProps;
  cloudSettings: GameCloudSettingsProps;
  onClose: () => void;
}
