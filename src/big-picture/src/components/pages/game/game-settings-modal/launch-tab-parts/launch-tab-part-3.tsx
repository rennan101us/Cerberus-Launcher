import type { LibraryGame, ShortcutLocation } from "@types";
import { FolderOpen, Trash } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Checkbox, FocusItem, HorizontalFocusGroup } from "../../../../common";
import { SettingsSection } from "../../../../../pages/settings/settings-section";
import { GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID, GAME_LAUNCH_SETTINGS_EXEC_PATH_CLEAR_ID, GAME_LAUNCH_SETTINGS_EXEC_PATH_SELECT_ID, GAME_LAUNCH_SETTINGS_HYDRA_PLAYTIME_ID } from "./launch-tab-part-1";
import type { ExecutableSectionProps } from "./launch-tab-part-2";

export function ExecutableSection({
  executablePath,
  onOpenExecPicker,
  onClearExecutablePath,
}: Readonly<ExecutableSectionProps>) {
  const { t } = useTranslation(["game_details", "big_picture"]);

  return (
    <SettingsSection
      className="game-launch-settings-tab__section"
      title={t("executable_section_title")}
      description={t("executable_section_description")}
    >
      <div className="game-launch-settings-tab__section-content">
        <HorizontalFocusGroup
          className="game-launch-settings-tab__exec-path-group"
          asChild
        >
          <div>
            <FocusItem
              id={GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID}
              actions={{ primary: () => onOpenExecPicker() }}
              asChild
            >
              <button
                type="button"
                className={`game-launch-settings-tab__exec-path-button${
                  executablePath
                    ? ""
                    : " game-launch-settings-tab__exec-path-button--placeholder"
                }`}
                onClick={() => onOpenExecPicker()}
              >
                {executablePath ?? t("no_executable_selected")}
              </button>
            </FocusItem>

            {executablePath ? (
              <Button
                focusId={GAME_LAUNCH_SETTINGS_EXEC_PATH_CLEAR_ID}
                variant="danger"
                icon={<Trash size={16} />}
                onClick={() => void onClearExecutablePath()}
                focusNavigationOverrides={{
                  left: {
                    type: "item",
                    itemId: GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID,
                  },
                }}
              >
                {t("clear_executable_path", { ns: "big_picture" })}
              </Button>
            ) : (
              <Button
                focusId={GAME_LAUNCH_SETTINGS_EXEC_PATH_SELECT_ID}
                variant="secondary"
                icon={<FolderOpen size={16} />}
                onClick={() => onOpenExecPicker()}
                focusNavigationOverrides={{
                  left: {
                    type: "item",
                    itemId: GAME_LAUNCH_SETTINGS_PRIMARY_CONTROL_ID,
                  },
                }}
              >
                {t("select_executable_path", { ns: "big_picture" })}
              </Button>
            )}
          </div>
        </HorizontalFocusGroup>
      </div>
    </SettingsSection>
  );
}

export interface SteamPlaytimeSectionProps {
  source?: "steam" | "epic";
  enableHydraPlaytimeTracking: LibraryGame["enableHydraPlaytimeTracking"];
  isNonSteamExecutable: boolean;
  onToggleHydraPlaytimeEnabled: (enabled: boolean) => Promise<void>;
}

export function SteamPlaytimeSection({
  source = "steam",
  enableHydraPlaytimeTracking,
  isNonSteamExecutable,
  onToggleHydraPlaytimeEnabled,
}: Readonly<SteamPlaytimeSectionProps>) {
  const { t } = useTranslation("game_details");

  return (
    <SettingsSection
      className="game-launch-settings-tab__section"
      title={t(`${source}_playtime_tracking_title`)}
      description={t(`${source}_playtime_tracking_description`)}
    >
      <div className="game-launch-settings-tab__section-content">
        <Checkbox
          block
          focusId={GAME_LAUNCH_SETTINGS_HYDRA_PLAYTIME_ID}
          label={t("enable_hydra_playtime_tracking")}
          secondaryText={
            isNonSteamExecutable
              ? t("steam_playtime_non_steam_executable_tooltip")
              : undefined
          }
          checked={isNonSteamExecutable || enableHydraPlaytimeTracking === true}
          disabled={isNonSteamExecutable}
          onChange={(checked) => {
            if (isNonSteamExecutable) return;
            void onToggleHydraPlaytimeEnabled(checked);
          }}
        />
      </div>
    </SettingsSection>
  );
}

export interface ShortcutSectionProps {
  canCreateShortcuts: boolean;
  isCustomGame: boolean;
  shouldShowCreateStartMenuShortcut: boolean;
  creatingSteamShortcut: boolean;
  steamShortcutExists: boolean;
  onCreateShortcut: (location: ShortcutLocation) => Promise<void>;
  onCreateSteamShortcut: () => Promise<void>;
  onDeleteSteamShortcut: () => Promise<void>;
}
