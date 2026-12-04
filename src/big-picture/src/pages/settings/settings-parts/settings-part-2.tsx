import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { BumperBadge, Tabs, type TabsItem, VerticalFocusGroup } from "../../../components";
import { useGamepad } from "../../../hooks";
import { CERBERUS_AI_PRIMARY_FOCUS_ID } from "../cerberus-ai";
import { NXNATIVE_PRIMARY_FOCUS_ID } from "../nxnative";
import { NavigationAudioService, type FocusOverrideTarget } from "../../../services";
import { GamepadButtonType } from "../../../types";
import { useVirtualKeyboardStore } from "../../../stores";
import { isRetroArchEmulationDeepLink, getEmulatorDetailDeepLinkSystem } from "../emulation/navigation";
import { GeneralSettingsSection } from "../general";
import { SETTINGS_PAGE_REGION_ID } from "../navigation";
import { COMPATIBILITY_COMMON_REDIST_BUTTON_ID, COMPATIBILITY_PROTON_OPTION_AUTO_FOCUS_ID, DOWNLOADS_BEHAVIOR_ITEM_FOCUS_IDS, DOWNLOADS_SOURCES_SECTION_REGION_ID, EMULATION_OVERVIEW_CARD_FOCUS_IDS, LANGUAGE_SECTION_BUTTON_ID, NOTIFICATIONS_LIBRARY_ITEM_FOCUS_IDS } from "../settings-navigation";
import "../page.scss";
import { getSettingsTabFromSearch, ALL_SETTINGS_TABS, getSettingsSectionFromSearch, SETTINGS_TAB_CONTENT, SETTINGS_PAGE_FADE_TRANSITION, SettingsTabPanel } from "./settings-part-1";
import type { SettingsTabId } from "./settings-part-1";

export default function Settings() {
  const { search } = useLocation();
  const [selectedTab, setSelectedTab] = useState<SettingsTabId>(
    getSettingsTabFromSearch(search) ?? ALL_SETTINGS_TABS[0].id
  );
  const { onButtonPressed, isActiveGamepadEvent } = useGamepad();
  const virtualKeyboardTarget = useVirtualKeyboardStore(
    (state) => state.target
  );
  const requestedSection = useMemo(
    () => getSettingsSectionFromSearch(search),
    [search]
  );

  const visibleTabs = useMemo(() => [...ALL_SETTINGS_TABS], []);

  const selectedTabIndex = visibleTabs.findIndex(
    (tab) => tab.id === selectedTab
  );
  const SelectedTabContent =
    SETTINGS_TAB_CONTENT[selectedTab] ?? GeneralSettingsSection;

  useEffect(() => {
    const requestedTab = getSettingsTabFromSearch(search);
    if (requestedTab && visibleTabs.some((tab) => tab.id === requestedTab)) {
      setSelectedTab(requestedTab);
      return;
    }

    setSelectedTab((current) =>
      visibleTabs.some((tab) => tab.id === current)
        ? current
        : (visibleTabs[0]?.id ?? ALL_SETTINGS_TABS[0].id)
    );
  }, [search, visibleTabs]);

  const selectTabByIndex = useCallback(
    (nextIndex: number) => {
      const clampedIndex = Math.max(
        0,
        Math.min(nextIndex, visibleTabs.length - 1)
      );
      const nextTab = visibleTabs[clampedIndex];

      if (!nextTab || nextTab.id === selectedTab) return false;

      setSelectedTab(nextTab.id);
      return true;
    },
    [selectedTab, visibleTabs]
  );

  useEffect(() => {
    const removeLeftBumper = onButtonPressed(
      GamepadButtonType.LEFT_BUMPER,
      (event) => {
        if (
          virtualKeyboardTarget ||
          !isActiveGamepadEvent(event) ||
          selectedTabIndex <= 0
        ) {
          return;
        }

        if (selectTabByIndex(selectedTabIndex - 1)) {
          NavigationAudioService.getInstance().play("scroll");
        }
      }
    );

    const removeRightBumper = onButtonPressed(
      GamepadButtonType.RIGHT_BUMPER,
      (event) => {
        if (
          virtualKeyboardTarget ||
          !isActiveGamepadEvent(event) ||
          selectedTabIndex >= visibleTabs.length - 1
        ) {
          return;
        }

        if (selectTabByIndex(selectedTabIndex + 1)) {
          NavigationAudioService.getInstance().play("scroll");
        }
      }
    );

    return () => {
      removeLeftBumper();
      removeRightBumper();
    };
  }, [
    isActiveGamepadEvent,
    onButtonPressed,
    selectTabByIndex,
    selectedTabIndex,
    virtualKeyboardTarget,
    visibleTabs.length,
  ]);

  const tabItems = useMemo(() => {
    return visibleTabs.map(
      (tab): TabsItem<SettingsTabId> => ({
        value: tab.id,
        label: tab.label,
      })
    );
  }, [visibleTabs]);

  const initialFocusTarget = useMemo<FocusOverrideTarget | null>(() => {
    const platform = globalThis.window.electron.platform;

    switch (selectedTab) {
      case "general":
        return {
          type: "item",
          itemId: LANGUAGE_SECTION_BUTTON_ID,
        };
      case "downloads":
        return requestedSection === "sources"
          ? {
              type: "region",
              regionId: DOWNLOADS_SOURCES_SECTION_REGION_ID,
              entryDirection: "down",
              preferRememberedFocus: false,
            }
          : {
              type: "item",
              itemId:
                DOWNLOADS_BEHAVIOR_ITEM_FOCUS_IDS.seedAfterDownloadComplete,
            };
      case "notifications":
        return {
          type: "item",
          itemId:
            NOTIFICATIONS_LIBRARY_ITEM_FOCUS_IDS.downloadNotificationsEnabled,
        };
      case "emulation":
        return isRetroArchEmulationDeepLink(search) ||
          getEmulatorDetailDeepLinkSystem(search)
          ? null
          : {
              type: "item",
              itemId: EMULATION_OVERVIEW_CARD_FOCUS_IDS.ps1,
            };
      case "integrations":
        return {
          type: "region",
          regionId: "settings-store-integrations",
          entryDirection: "down",
          preferRememberedFocus: false,
        };
      case "cerberus-ai":
        return {
          type: "item",
          itemId: CERBERUS_AI_PRIMARY_FOCUS_ID,
        };
      case "nxnative":
        return {
          type: "item",
          itemId: NXNATIVE_PRIMARY_FOCUS_ID,
        };
      case "compatibility":
        return {
          type: "item",
          itemId:
            platform === "darwin"
              ? "settings-bw-bottle-strategy"
              : platform === "win32"
                ? COMPATIBILITY_COMMON_REDIST_BUTTON_ID
                : COMPATIBILITY_PROTON_OPTION_AUTO_FOCUS_ID,
        };
      default:
        return null;
    }
  }, [requestedSection, search, selectedTab]);

  return (
    <VerticalFocusGroup regionId={SETTINGS_PAGE_REGION_ID} asChild>
      <motion.section
        className="settings-page"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={SETTINGS_PAGE_FADE_TRANSITION}
      >
        <div className="settings-page__stack">
          <div className="settings-page__tabs-wrap">
            <Tabs
              className="settings-page__tabs"
              items={tabItems}
              value={selectedTab}
              onValueChange={setSelectedTab}
              variant="settings"
              ariaLabel="Settings categories"
              beforeTabs={<BumperBadge label="LB" />}
              afterTabs={<BumperBadge label="RB" />}
            />
          </div>

          <section className="settings-page__content">
            <AnimatePresence mode="wait" initial={false}>
              <SettingsTabPanel
                selectedTab={selectedTab}
                initialFocusTarget={initialFocusTarget}
              >
                <SelectedTabContent className="settings-page__copy" />
              </SettingsTabPanel>
            </AnimatePresence>
          </section>
        </div>
      </motion.section>
    </VerticalFocusGroup>
  );
}
