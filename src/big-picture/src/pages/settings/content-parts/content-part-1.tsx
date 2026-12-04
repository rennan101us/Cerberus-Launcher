import type { FocusOverrideTarget } from "../../../services";
import { isAchievementSouvenirsEnabled } from "@shared";
import type { UserPreferences } from "@types";

export interface SettingsSectionProps {
  className?: string;
  firstItemUpTarget?: FocusOverrideTarget;
  lastItemDownTarget?: FocusOverrideTarget;
}

export interface ContentForm {
  autoplayGameTrailers: boolean;
  disableNsfwAlert: boolean;
  hideNsfwGames: boolean;
  hideAiGames: boolean;
  showHiddenAchievementsDescription: boolean;
  enableSteamAchievements: boolean;
  enableAchievementSouvenirs: boolean;
  autoplayAnimatedArtwork: boolean;
  persistFiltersAndSorting: boolean;
}

export interface ContentItem {
  id: string;
  focusId: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const DEFAULT_FORM: ContentForm = {
  autoplayGameTrailers: true,
  disableNsfwAlert: false,
  hideNsfwGames: false,
  hideAiGames: false,
  showHiddenAchievementsDescription: false,
  enableSteamAchievements: false,
  enableAchievementSouvenirs: isAchievementSouvenirsEnabled(
    undefined,
    globalThis.window.electron.platform
  ),
  autoplayAnimatedArtwork: false,
  persistFiltersAndSorting: false,
};

export const buildForm = (preferences: UserPreferences | null): ContentForm =>
  preferences
    ? {
        autoplayGameTrailers: preferences.autoplayGameTrailers ?? true,
        disableNsfwAlert: preferences.disableNsfwAlert ?? false,
        hideNsfwGames: preferences.hideNsfwGames ?? false,
        hideAiGames: preferences.hideAiGames ?? false,
        showHiddenAchievementsDescription:
          preferences.showHiddenAchievementsDescription ?? false,
        enableSteamAchievements: preferences.enableSteamAchievements ?? false,
        enableAchievementSouvenirs: isAchievementSouvenirsEnabled(
          preferences.enableAchievementSouvenirs,
          globalThis.window.electron.platform
        ),
        autoplayAnimatedArtwork: preferences.autoplayAnimatedArtwork ?? false,
        persistFiltersAndSorting: preferences.persistFiltersAndSorting ?? false,
      }
    : DEFAULT_FORM;
