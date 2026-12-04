import type { ProtonVersion, UserPreferences } from "@types";
import type { FocusOverrides } from "../../../services";

export interface SettingsSectionProps {
  className?: string;
}

export interface CompatibilityForm {
  defaultProtonPath: string;
  autoRunGamemode: boolean;
  autoRunMangohud: boolean;
}

export interface CompatibilityPreferenceValues {
  defaultProtonPath?: string | null;
  autoRunGamemode?: boolean;
  autoRunMangohud?: boolean;
}

export interface CompatibilityItem {
  focusId: string;
  render: (navigationOverrides: FocusOverrides) => React.JSX.Element;
  disabled?: boolean;
}

export interface ProtonOption {
  focusId: string;
  value: string;
  title: string;
  description: string;
  disabled: boolean;
}

export const DEFAULT_FORM: CompatibilityForm = {
  defaultProtonPath: "",
  autoRunGamemode: false,
  autoRunMangohud: false,
};

export const buildForm = (preferences: UserPreferences | null): CompatibilityForm =>
  preferences
    ? {
        defaultProtonPath: preferences.defaultProtonPath ?? "",
        autoRunGamemode: preferences.autoRunGamemode ?? false,
        autoRunMangohud: preferences.autoRunMangohud ?? false,
      }
    : DEFAULT_FORM;

export function getProtonSourceDescription(version: ProtonVersion | null) {
  if (!version) {
    return "Uses the default UMU-managed Proton version.";
  }

  if (
    version.source === "compatibility_tools" ||
    version.path.includes("compatibilitytools.d")
  ) {
    return "Installed in Steam compatibilitytools.d.";
  }

  return "Installed in Steam.";
}
