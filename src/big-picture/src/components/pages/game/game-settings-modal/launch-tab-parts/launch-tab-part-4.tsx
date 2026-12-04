import SteamLogo from "@renderer/assets/steam-logo.svg?react";
import { Monitor, Trash } from "lucide-react";
import { type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Button, HorizontalFocusGroup, Input } from "../../../../common";
import { SettingsSection } from "../../../../../pages/settings/settings-section";
import { GAME_LAUNCH_SETTINGS_SHORTCUT_STEAM_ID, GAME_LAUNCH_SETTINGS_SHORTCUT_DESKTOP_ID, GAME_LAUNCH_SETTINGS_SHORTCUT_START_MENU_ID, GAME_LAUNCH_SETTINGS_OPTIONS_INPUT_ID, GAME_LAUNCH_SETTINGS_OPTIONS_CLEAR_ID } from "./launch-tab-part-1";
import type { ShortcutSectionProps } from "./launch-tab-part-3";

export function ShortcutSection({
  canCreateShortcuts,
  isCustomGame,
  shouldShowCreateStartMenuShortcut,
  creatingSteamShortcut,
  steamShortcutExists,
  onCreateShortcut,
  onCreateSteamShortcut,
  onDeleteSteamShortcut,
}: Readonly<ShortcutSectionProps>) {
  const { t } = useTranslation("game_details");

  let steamShortcutButton: ReactNode = null;

  if (!isCustomGame) {
    if (steamShortcutExists) {
      steamShortcutButton = (
        <Button
          focusId={GAME_LAUNCH_SETTINGS_SHORTCUT_STEAM_ID}
          variant="danger"
          loading={creatingSteamShortcut}
          icon={<SteamLogo />}
          onClick={() => {
            onDeleteSteamShortcut().catch(() => {});
          }}
          focusNavigationOverrides={
            canCreateShortcuts
              ? {
                  left: {
                    type: "item",
                    itemId: GAME_LAUNCH_SETTINGS_SHORTCUT_DESKTOP_ID,
                  },
                }
              : undefined
          }
        >
          {t("delete_steam_shortcut")}
        </Button>
      );
    } else if (canCreateShortcuts) {
      steamShortcutButton = (
        <Button
          focusId={GAME_LAUNCH_SETTINGS_SHORTCUT_STEAM_ID}
          variant="secondary"
          loading={creatingSteamShortcut}
          icon={<SteamLogo />}
          onClick={() => {
            onCreateSteamShortcut().catch(() => {});
          }}
          focusNavigationOverrides={{
            left: {
              type: "item",
              itemId: GAME_LAUNCH_SETTINGS_SHORTCUT_DESKTOP_ID,
            },
          }}
        >
          {t("create_steam_shortcut")}
        </Button>
      );
    }
  }

  return (
    <SettingsSection
      className="game-launch-settings-tab__section"
      title={t("shortcuts_section_title")}
      description={t("shortcuts_section_description")}
    >
      <div className="game-launch-settings-tab__section-content">
        <HorizontalFocusGroup className="game-launch-settings-tab__shortcuts-row">
          {canCreateShortcuts ? (
            <Button
              focusId={GAME_LAUNCH_SETTINGS_SHORTCUT_DESKTOP_ID}
              variant="secondary"
              icon={<Monitor size={16} />}
              onClick={() => {
                void onCreateShortcut("desktop");
              }}
            >
              {t("create_shortcut")}
            </Button>
          ) : null}

          {steamShortcutButton}

          {canCreateShortcuts && shouldShowCreateStartMenuShortcut ? (
            <Button
              focusId={GAME_LAUNCH_SETTINGS_SHORTCUT_START_MENU_ID}
              variant="secondary"
              onClick={() => {
                void onCreateShortcut("start_menu");
              }}
              focusNavigationOverrides={{
                left: {
                  type: "item",
                  itemId: isCustomGame
                    ? GAME_LAUNCH_SETTINGS_SHORTCUT_DESKTOP_ID
                    : GAME_LAUNCH_SETTINGS_SHORTCUT_STEAM_ID,
                },
              }}
            >
              {t("create_start_menu_shortcut")}
            </Button>
          ) : null}
        </HorizontalFocusGroup>
      </div>
    </SettingsSection>
  );
}

export interface LaunchOptionsSectionProps {
  launchOptions: string;
  onChangeLaunchOptions: (value: string) => void;
  onBlurLaunchOptions: () => void;
  onClearLaunchOptions: () => void;
}

export function LaunchOptionsSection({
  launchOptions,
  onChangeLaunchOptions,
  onBlurLaunchOptions,
  onClearLaunchOptions,
}: Readonly<LaunchOptionsSectionProps>) {
  const { t } = useTranslation(["game_details", "big_picture"]);
  const isLinux = globalThis.window.electron.platform === "linux";
  const description = isLinux ? (
    <Trans
      i18nKey="launch_options_description_linux"
      ns="game_details"
      defaults="Add game launch arguments, or use <code>%command%</code> to wrap the launch command."
      components={{
        code: <code className="game-launch-settings-tab__inline-code" />,
      }}
    />
  ) : (
    t("launch_options_description")
  );

  return (
    <SettingsSection
      className="game-launch-settings-tab__section"
      title={t("launch_options")}
      description={description}
    >
      <div className="game-launch-settings-tab__section-content">
        <HorizontalFocusGroup
          className="game-launch-settings-tab__launch-options-row"
          asChild
        >
          <div>
            <Input
              focusId={GAME_LAUNCH_SETTINGS_OPTIONS_INPUT_ID}
              className="game-launch-settings-tab__launch-options-input"
              value={launchOptions}
              placeholder={t("launch_options_placeholder")}
              onChange={(event) => onChangeLaunchOptions(event.target.value)}
              onBlur={onBlurLaunchOptions}
            />

            <Button
              focusId={GAME_LAUNCH_SETTINGS_OPTIONS_CLEAR_ID}
              variant="danger"
              icon={<Trash size={16} />}
              disabled={launchOptions.trim().length === 0}
              onClick={() => {
                onClearLaunchOptions();
              }}
              focusNavigationOverrides={{
                left: {
                  type: "item",
                  itemId: GAME_LAUNCH_SETTINGS_OPTIONS_INPUT_ID,
                },
              }}
            >
              {t("clear_launch_args", { ns: "big_picture" })}
            </Button>
          </div>
        </HorizontalFocusGroup>
      </div>
    </SettingsSection>
  );
}
