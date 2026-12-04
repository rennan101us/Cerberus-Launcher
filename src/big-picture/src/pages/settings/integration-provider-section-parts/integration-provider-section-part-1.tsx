import type { UserPreferences } from "@types";
import type { FocusOverrideTarget } from "../../../services";
import { type IntegrationProviderId } from "../settings-navigation";

export type IntegrationPreferenceKey = Extract<
  keyof UserPreferences,
  | "realDebridApiToken"
  | "premiumizeApiToken"
  | "allDebridApiToken"
  | "torBoxApiToken"
>;

export type IntegrationStatus =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "success"; identity: string | null; token: string | null };

export interface IntegrationForm {
  enabled: boolean;
  token: string | null;
}

export interface IntegrationProviderConfig<TUser> {
  id: IntegrationProviderId;
  title: string;
  description: string;
  checkboxLabel: string;
  tokenPreferenceKey: IntegrationPreferenceKey;
  tokenUrl: string;
  authenticate: (apiToken: string) => Promise<TUser>;
  getSuccessIdentity: (user: TUser) => string | null;
  getSuccessToastMessage?: (user: TUser) => string | null;
  getValidationErrorMessage?: (user: TUser) => string | null;
  upTarget: FocusOverrideTarget;
  downTarget: FocusOverrideTarget;
}

export function getSuccessMessage(title: string, identity: string | null) {
  if (!identity) {
    return `${title} is connected.`;
  }

  return `${title} is connected as ${identity}.`;
}

export const SETTINGS_TOAST_OPTIONS = {
  fallbackVisual: "settings" as const,
};
