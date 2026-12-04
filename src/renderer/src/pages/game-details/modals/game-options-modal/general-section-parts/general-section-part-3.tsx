import { useTranslation } from "react-i18next";
import { useId } from "react";
import { Tooltip } from "react-tooltip";
import { CheckboxField } from "@renderer/components";
import type { LibraryGame, ShortcutLocation } from "@types";

export interface DriveInfo {
  root: string;
  label: string;
  free: number;
  total: number;
}

export interface GeneralSettingsSectionProps {
  game: LibraryGame;
  gameTitle: string;
  launchOptions: string;
  updatingGameTitle: boolean;
  creatingSteamShortcut: boolean;
  shouldShowCreateStartMenuShortcut: boolean;
  shouldShowWinePrefixConfiguration: boolean;
  loadingSaveFolder: boolean;
  saveFolderPath: string | null;
  steamShortcutExists: boolean;
  onChangeExecutableLocation: () => Promise<void>;
  onClearExecutablePath: () => Promise<void>;
  onOpenGameExecutablePath: () => Promise<void>;
  onAddTrackingExecutable?: () => Promise<void> | void;
  onRemoveTrackingExecutable?: (index: number) => Promise<void> | void;
  onOpenSaveFolder: () => Promise<void>;
  onCreateShortcut: (location: ShortcutLocation) => Promise<void>;
  onCreateSteamShortcut: () => void;
  onDeleteSteamShortcut: () => Promise<void>;
  onChangeGameTitle: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onBlurGameTitle: () => Promise<void>;
  onResetGameTitle?: () => void;
  onChangeLaunchOptions: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onBlurLaunchOptions?: () => void;
  onClearLaunchOptions: () => Promise<void>;
  onToggleHydraPlaytimeEnabled: (enabled: boolean) => Promise<void>;
  isNonSteamExecutable: boolean;
  isTransferring: boolean;
  transferProgress: number;
  drives: DriveInfo[];
  onStartTransfer: (destPath: string) => Promise<void>;
  onCancelDriveSelection: () => void;
  transferSpeed?: number;
  transferETA?: number;
  showCancelConfirm?: boolean;
  onShowCancelConfirm?: () => void;
  onHideCancelConfirm?: () => void;
  onConfirmCancelTransfer?: () => void;
  showTitleSection?: boolean;
  showExecutableSection?: boolean;
  showTransferSection?: boolean;
  showShortcutsSection?: boolean;
  showLaunchOptionsSection?: boolean;
  showSteamPlaytimeSection?: boolean;
  showSwitchLocationsSection?: boolean;
}

export function formatETA(seconds: number) {
  if (seconds <= 0) return "";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  if (seconds < 86400) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return `${h}h ${m}m`;
  }
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  return `${d}d ${h}h`;
}

export function fmt(b: number) {
  if (b >= 1e12) return (b / 1e12).toFixed(1) + " TB";
  if (b >= 1e9) return (b / 1e9).toFixed(1) + " GB";
  if (b >= 1e6) return (b / 1e6).toFixed(1) + " MB";
  return (b / 1e3).toFixed(0) + " KB";
}

export const isBatchExecutable = (executablePath?: string | null) =>
  !!executablePath && /\.(bat|cmd)$/i.test(executablePath);

export const supportsTrackingExecutables = (executablePath?: string | null) =>
  !!executablePath && /\.(bat|cmd|exe)$/i.test(executablePath);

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
  const tooltipId = useId();

  return (
    <div className="game-options-modal__section">
      <div className="game-options-modal__header">
        <h2>{t(`${source}_playtime_tracking_title`)}</h2>
        <h4 className="game-options-modal__header-description">
          {t(`${source}_playtime_tracking_description`)}
        </h4>
      </div>

      <CheckboxField
        label={
          <span
            className="game-options-modal__steam-playtime-label"
            data-tooltip-id={tooltipId}
            data-tooltip-content={
              isNonSteamExecutable
                ? t("steam_playtime_non_steam_executable_tooltip")
                : undefined
            }
          >
            {t("enable_hydra_playtime_tracking")}
          </span>
        }
        checked={isNonSteamExecutable || enableHydraPlaytimeTracking === true}
        disabled={isNonSteamExecutable}
        onChange={(event) =>
          void onToggleHydraPlaytimeEnabled(event.target.checked)
        }
      />

      {isNonSteamExecutable && <Tooltip id={tooltipId} />}
    </div>
  );
}
