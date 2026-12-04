import type { UserPreferences } from "@types";
import type { FocusOverrideTarget } from "../../../services";

export interface BigPictureSettingsSectionProps {
  className?: string;
  includeStartup?: boolean;
  firstItemUpTarget?: FocusOverrideTarget;
  lastItemDownTarget?: FocusOverrideTarget;
}

export interface BigPictureForm {
  launchInBigPicture: boolean;
  bigPictureLaunchToLibraryPage: boolean;
  bigPictureSoundsEnabled: boolean;
  bigPictureVirtualKeyboardEnabled: boolean;
}

export interface BigPictureItem {
  id: string;
  focusId: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const DEFAULT_FORM: BigPictureForm = {
  launchInBigPicture: false,
  bigPictureLaunchToLibraryPage: false,
  bigPictureSoundsEnabled: true,
  bigPictureVirtualKeyboardEnabled: true,
};

export const buildForm = (preferences: UserPreferences | null): BigPictureForm =>
  preferences
    ? {
        launchInBigPicture: preferences.launchInBigPicture ?? false,
        bigPictureLaunchToLibraryPage:
          preferences.bigPictureLaunchToLibraryPage ??
          preferences.launchToLibraryPage ??
          false,
        bigPictureSoundsEnabled: preferences.bigPictureSoundsEnabled ?? true,
        bigPictureVirtualKeyboardEnabled:
          preferences.bigPictureVirtualKeyboardEnabled ?? true,
      }
    : DEFAULT_FORM;
