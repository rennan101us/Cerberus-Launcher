import { motion } from "framer-motion";
import { useEffect } from "react";
import { useNavigationActions } from "../../../hooks";
import { CerberusAiSettingsSection } from "../cerberus-ai";
import { NxNativeBigPictureSettingsSection } from "../nxnative";
import { type FocusOverrideTarget } from "../../../services";
import { CompatibilitySettingsSection } from "../compatibility";
import { DownloadsSettingsSection } from "../downloads";
import { EmulationSettingsSection } from "../emulation";
import { GeneralSettingsSection } from "../general";
import { IntegrationsSettingsSection } from "../integrations";
import { NotificationsSettingsSection } from "../notifications";
import { MusicSettingsSection } from "../music-settings-section";
import { AboutSettingsSection } from "../about";

export const ALL_SETTINGS_TABS = [
  { id: "general", label: "General" },
  { id: "cerberus-ai", label: "Cerberus IA" },
  { id: "music", label: "Música" },
  { id: "downloads", label: "Downloads" },
  { id: "notifications", label: "Notifications" },
  { id: "emulation", label: "Emulation" },
  { id: "integrations", label: "Integrations" },
  { id: "nxnative", label: "Switch 1 & 2" },
  { id: "compatibility", label: "Compatibility" },
  { id: "about", label: "About" },
] as const;

export const SETTINGS_PAGE_FADE_TRANSITION = {
  duration: 0.24,
  ease: "easeOut",
} as const;

export const SETTINGS_TAB_FADE_TRANSITION = {
  duration: 0.18,
  ease: "easeOut",
} as const;

export type SettingsTabId = (typeof ALL_SETTINGS_TABS)[number]["id"];

export type SettingsSectionId = "sources";

export type SettingsSectionComponentProps = {
  className?: string;
};

export function getSettingsTabFromSearch(search: string): SettingsTabId | null {
  const tab = new URLSearchParams(search).get("tab");

  if (tab === "content" || tab === "big-picture") {
    return "general";
  }

  return ALL_SETTINGS_TABS.some((item) => item.id === tab)
    ? (tab as SettingsTabId)
    : null;
}

export function getSettingsSectionFromSearch(
  search: string
): SettingsSectionId | null {
  const section = new URLSearchParams(search).get("section");

  return section === "sources" ? section : null;
}

export const SETTINGS_TAB_CONTENT: Record<
  SettingsTabId,
  (props: SettingsSectionComponentProps) => React.JSX.Element | null
> = {
  general: GeneralSettingsSection,
  "cerberus-ai": CerberusAiSettingsSection,
  music: MusicSettingsSection,
  downloads: DownloadsSettingsSection,
  notifications: NotificationsSettingsSection,
  emulation: EmulationSettingsSection,
  integrations: IntegrationsSettingsSection,
  nxnative: NxNativeBigPictureSettingsSection,
  compatibility: CompatibilitySettingsSection,
  about: AboutSettingsSection,
};

export function SettingsTabPanel({
  selectedTab,
  initialFocusTarget,
  children,
}: Readonly<{
  selectedTab: SettingsTabId;
  initialFocusTarget: FocusOverrideTarget | null;
  children: React.JSX.Element;
}>) {
  const { setFocus, setFocusRegion } = useNavigationActions();

  useEffect(() => {
    if (!initialFocusTarget) return;

    const frameId = globalThis.window.requestAnimationFrame(() => {
      if (initialFocusTarget.type === "item") {
        setFocus(initialFocusTarget.itemId);
        return;
      }

      if (initialFocusTarget.type === "region") {
        setFocusRegion(
          initialFocusTarget.regionId,
          initialFocusTarget.entryDirection,
          {
            initialFocusId: initialFocusTarget.initialFocusId,
            preferRememberedFocus: initialFocusTarget.preferRememberedFocus,
          }
        );
      }
    });

    return () => {
      globalThis.window.cancelAnimationFrame(frameId);
    };
  }, [initialFocusTarget, setFocus, setFocusRegion]);

  return (
    <motion.div
      key={selectedTab}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SETTINGS_TAB_FADE_TRANSITION}
    >
      {children}
    </motion.div>
  );
}
