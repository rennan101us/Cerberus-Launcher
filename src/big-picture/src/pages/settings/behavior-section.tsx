import "./behavior-section.scss";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Checkbox, VerticalFocusGroup } from "../../components";
import type { FocusOverrides } from "../../services";
import { useUserPreferences } from "../../hooks";
import {
  BEHAVIOR_ITEM_FOCUS_IDS,
  BEHAVIOR_SECTION_REGION_ID,
  BIG_PICTURE_AUDIO_SECTION_REGION_ID,
} from "./settings-navigation";
import { SettingsSection } from "./settings-section";
import type { UserPreferences } from "@types";

interface BehaviorSectionProps {
  className?: string;
}

interface BehaviorForm {
  preferQuitInsteadOfHiding: boolean;
  runAtStartup: boolean;
  startMinimized: boolean;
  hideToTrayOnGameStart: boolean;
  launchInBigPicture: boolean;
  launchToLibraryPage: boolean;
  enableAutoInstall: boolean;
}

interface BehaviorItem {
  id: string;
  focusId: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

const DEFAULT_FORM: BehaviorForm = {
  preferQuitInsteadOfHiding: false,
  runAtStartup: false,
  startMinimized: false,
  hideToTrayOnGameStart: false,
  launchInBigPicture: false,
  launchToLibraryPage: false,
  enableAutoInstall: false,
};

const buildForm = (preferences: UserPreferences | null): BehaviorForm =>
  preferences
    ? {
        preferQuitInsteadOfHiding:
          preferences.preferQuitInsteadOfHiding ?? false,
        runAtStartup: preferences.runAtStartup ?? false,
        startMinimized: preferences.startMinimized ?? false,
        hideToTrayOnGameStart: preferences.hideToTrayOnGameStart ?? false,
        launchInBigPicture: preferences.launchInBigPicture ?? false,
        launchToLibraryPage:
          preferences.bigPictureLaunchToLibraryPage ??
          preferences.launchToLibraryPage ??
          false,
        enableAutoInstall: preferences.enableAutoInstall ?? false,
      }
    : DEFAULT_FORM;

export function BehaviorSection({ className }: Readonly<BehaviorSectionProps>) {
  const { t } = useTranslation("big_picture");
  const userPreferences = useUserPreferences();
  const showRunAtStartup = !globalThis.window.electron.isPortableVersion;
  const [form, setForm] = useState<BehaviorForm>(() =>
    buildForm(userPreferences)
  );

  useEffect(() => {
    if (!userPreferences) return;

    setForm(buildForm(userPreferences));
  }, [userPreferences]);

  const isLinux = globalThis.window.electron.platform === "linux";

  const updateUserPreferences = async (
    values: Partial<BehaviorForm> & { bigPictureLaunchToLibraryPage?: boolean },
    autoLaunchOptions?: { enabled: boolean; minimized: boolean }
  ) => {
    const nextForm = { ...form, ...values };
    setForm(nextForm);

    await globalThis.window.electron.updateUserPreferences(values);

    if (autoLaunchOptions) {
      globalThis.window.electron.autoLaunch(autoLaunchOptions);
    }
  };

  const items = useMemo<BehaviorItem[]>(() => {
    const baseItems: BehaviorItem[] = [
      {
        id: "prefer-quit-instead-of-hiding",
        focusId: BEHAVIOR_ITEM_FOCUS_IDS.preferQuitInsteadOfHiding,
        label: t("prefer_quit_instead_of_hiding", {
          defaultValue: "Não ocultar o Cerberus ao fechar",
        }),
        checked: form.preferQuitInsteadOfHiding,
        disabled: false,
        onChange: (checked: boolean) =>
          void updateUserPreferences({ preferQuitInsteadOfHiding: checked }),
      },
      {
        id: "hide-to-tray-on-game-start",
        focusId: BEHAVIOR_ITEM_FOCUS_IDS.hideToTrayOnGameStart,
        label: t("hide_to_tray_on_game_start", {
          defaultValue: "Ocultar o Cerberus na bandeja ao iniciar um jogo",
        }),
        checked: form.hideToTrayOnGameStart,
        disabled: false,
        onChange: (checked: boolean) =>
          void updateUserPreferences({ hideToTrayOnGameStart: checked }),
      },
      ...(showRunAtStartup
        ? [
            {
              id: "launch-with-system",
              focusId: BEHAVIOR_ITEM_FOCUS_IDS.runAtStartup,
              label: t("launch_with_system", {
                defaultValue: "Iniciar o Cerberus com o sistema",
              }),
              checked: form.runAtStartup,
              disabled: false,
              onChange: (checked: boolean) =>
                void updateUserPreferences(
                  { runAtStartup: checked },
                  {
                    enabled: checked,
                    minimized: form.startMinimized,
                  }
                ),
            },
            {
              id: "launch-minimized",
              focusId: BEHAVIOR_ITEM_FOCUS_IDS.startMinimized,
              label: t("launch_minimized", {
                defaultValue: "Iniciar o Cerberus minimizado",
              }),
              checked: form.runAtStartup && form.startMinimized,
              disabled: !form.runAtStartup,
              onChange: (checked: boolean) =>
                void updateUserPreferences(
                  { startMinimized: checked },
                  {
                    enabled: form.runAtStartup,
                    minimized: checked,
                  }
                ),
            },
          ]
        : []),
      {
        id: "launch-to-library-page",
        focusId: BEHAVIOR_ITEM_FOCUS_IDS.launchToLibraryPage,
        label: t("settings_launch_big_picture_in_library_page"),
        checked: form.launchToLibraryPage,
        disabled: false,
        onChange: (checked: boolean) =>
          void updateUserPreferences({
            launchToLibraryPage: checked,
            bigPictureLaunchToLibraryPage: checked,
          }),
      },
      ...(isLinux
        ? [
            {
              id: "enable-auto-install",
              focusId: BEHAVIOR_ITEM_FOCUS_IDS.enableAutoInstall,
              label: "Download updates automatically",
              checked: form.enableAutoInstall,
              disabled: false,
              onChange: (checked: boolean) =>
                void updateUserPreferences({ enableAutoInstall: checked }),
            },
          ]
        : []),
    ];

    return baseItems;
  }, [form, isLinux, showRunAtStartup]);

  const navigationOverridesByFocusId = useMemo<
    Record<string, FocusOverrides>
  >(() => {
    const focusableItems = items.filter((item) => !item.disabled);

    return Object.fromEntries(
      focusableItems.map((item, index) => {
        const previousItem = focusableItems[index - 1];
        const nextItem = focusableItems[index + 1];

        return [
          item.focusId,
          {
            up: previousItem
              ? {
                  type: "item",
                  itemId: previousItem.focusId,
                }
              : {
                  type: "region",
                  regionId: "content-section-region",
                  entryDirection: "up",
                  preferRememberedFocus: true,
                },
            down: nextItem
              ? {
                  type: "item",
                  itemId: nextItem.focusId,
                }
              : {
                  type: "region",
                  regionId: BIG_PICTURE_AUDIO_SECTION_REGION_ID,
                  entryDirection: "down",
                  preferRememberedFocus: false,
                },
          } satisfies FocusOverrides,
        ];
      })
    );
  }, [items]);

  return (
    <SettingsSection
      title="Behavior"
      description="Quality of Life stuff to make your experience better."
      className={className}
    >
      <VerticalFocusGroup regionId={BEHAVIOR_SECTION_REGION_ID} asChild>
        <div className="behavior-section__content">
          {items.map((item) => (
            <Checkbox
              key={item.id}
              id={item.id}
              label={item.label}
              checked={item.checked}
              disabled={item.disabled}
              focusId={item.focusId}
              navigationOverrides={navigationOverridesByFocusId[item.focusId]}
              block
              onChange={item.onChange}
            />
          ))}
        </div>
      </VerticalFocusGroup>
    </SettingsSection>
  );
}
