import { isSteamImportedGame } from "@renderer/helpers";
import { platformToSystem } from "@shared";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileExplorerModal, VerticalFocusGroup } from "../../../../common";
import { GameStorageTransferSection } from "../game-storage-transfer-section";
import "../launch-tab.scss";
import { LaunchboxDiscsSection } from "./launch-tab-part-2";
import { ExecutableSection, SteamPlaytimeSection } from "./launch-tab-part-3";
import { ShortcutSection, LaunchOptionsSection } from "./launch-tab-part-4";
import type { GameLaunchSettingsProps } from "./launch-tab-part-1";

export function GameLaunchSettingsTab({
  game,
  launchOptions,
  creatingSteamShortcut,
  steamShortcutExists,
  shouldShowCreateStartMenuShortcut,
  execPickerInitialPath,
  execPickerFilters,
  discPickerFilters,
  isNonSteamExecutable,
  onProcessExecPath,
  onClearExecutablePath,
  onChangeLaunchOptions,
  onBlurLaunchOptions,
  onClearLaunchOptions,
  onCreateShortcut,
  onCreateSteamShortcut,
  onDeleteSteamShortcut,
  onSelectDisc,
  onToggleDontAskDiscSelection,
  onProcessDiscPath,
  onProcessDiscExecutablePath,
  onRemoveSelectedDisc,
  onRemoveAllDiscs,
  onUninstallPort,
  onToggleHydraPlaytimeEnabled,
}: Readonly<GameLaunchSettingsProps>) {
  const { t } = useTranslation("game_details");
  const [execPickerOpen, setExecPickerOpen] = useState(false);
  const [discPickerOpen, setDiscPickerOpen] = useState(false);
  const [discExecutablePickerOpen, setDiscExecutablePickerOpen] =
    useState(false);
  const isCustomGame = game.shop === "custom";
  const discs = game.discs ?? [];
  const selectedDisc =
    discs.find((disc) => disc.path === game.selectedDiscPath) ??
    discs[0] ??
    null;
  const handleExecPicked = useCallback(
    (path: string) => {
      setExecPickerOpen(false);
      void onProcessExecPath(path);
    },
    [onProcessExecPath]
  );

  const handleExecPickerClose = useCallback(() => {
    setExecPickerOpen(false);
  }, []);

  const handleOpenExecPicker = useCallback(() => {
    setExecPickerOpen(true);
  }, []);

  const handleDiscPicked = useCallback(
    (path: string) => {
      setDiscPickerOpen(false);
      void onProcessDiscPath(path);
    },
    [onProcessDiscPath]
  );

  const handleDiscPickerClose = useCallback(() => {
    setDiscPickerOpen(false);
  }, []);

  const handleOpenDiscPicker = useCallback(() => {
    setDiscPickerOpen(true);
  }, []);

  const handleDiscExecutablePicked = useCallback(
    (path: string) => {
      setDiscExecutablePickerOpen(false);
      void onProcessDiscExecutablePath(path);
    },
    [onProcessDiscExecutablePath]
  );

  const handleDiscExecutablePickerClose = useCallback(() => {
    setDiscExecutablePickerOpen(false);
  }, []);

  const handleOpenDiscExecutablePicker = useCallback(() => {
    setDiscExecutablePickerOpen(true);
  }, []);

  return (
    <>
      <VerticalFocusGroup className="game-launch-settings-tab">
        {game.shop === "launchbox" ? (
          <LaunchboxDiscsSection
            discs={discs}
            selectedDisc={selectedDisc}
            dontAskDiscSelection={game.dontAskDiscSelection}
            onSelectDisc={onSelectDisc}
            onAddDiscFile={handleOpenDiscPicker}
            onAddExecutableFile={handleOpenDiscExecutablePicker}
            onRemoveSelectedDisc={onRemoveSelectedDisc}
            onRemoveAllDiscs={onRemoveAllDiscs}
            onUninstallPort={onUninstallPort}
            onToggleDontAskDiscSelection={onToggleDontAskDiscSelection}
          />
        ) : (
          <ExecutableSection
            executablePath={game.executablePath}
            onOpenExecPicker={handleOpenExecPicker}
            onClearExecutablePath={onClearExecutablePath}
          />
        )}

        {(isSteamImportedGame(game) ||
          (game.shop === "epic" && game.hasActiveEpicImport)) && (
          <SteamPlaytimeSection
            enableHydraPlaytimeTracking={game.enableHydraPlaytimeTracking}
            isNonSteamExecutable={
              game.shop === "epic" ? false : isNonSteamExecutable
            }
            source={game.shop === "epic" ? "epic" : "steam"}
            onToggleHydraPlaytimeEnabled={onToggleHydraPlaytimeEnabled}
          />
        )}

        {(game.shop !== "launchbox" ||
          discs.length > 0 ||
          steamShortcutExists) && (
          <ShortcutSection
            canCreateShortcuts={game.shop !== "launchbox" || discs.length > 0}
            isCustomGame={isCustomGame}
            shouldShowCreateStartMenuShortcut={
              shouldShowCreateStartMenuShortcut
            }
            creatingSteamShortcut={creatingSteamShortcut}
            steamShortcutExists={steamShortcutExists}
            onCreateShortcut={onCreateShortcut}
            onCreateSteamShortcut={onCreateSteamShortcut}
            onDeleteSteamShortcut={onDeleteSteamShortcut}
          />
        )}

        <LaunchOptionsSection
          launchOptions={launchOptions}
          onChangeLaunchOptions={onChangeLaunchOptions}
          onBlurLaunchOptions={onBlurLaunchOptions}
          onClearLaunchOptions={onClearLaunchOptions}
        />

        <GameStorageTransferSection game={game} />
      </VerticalFocusGroup>

      <FileExplorerModal
        visible={execPickerOpen}
        onClose={handleExecPickerClose}
        onSelect={handleExecPicked}
        title={t("executable_section_title")}
        initialPath={execPickerInitialPath}
        filters={execPickerFilters}
      />

      <FileExplorerModal
        visible={discPickerOpen}
        onClose={handleDiscPickerClose}
        onSelect={handleDiscPicked}
        title={t("add_disc")}
        filters={discPickerFilters}
        selectDirectory={platformToSystem(game.platform) === "ps4"}
      />

      <FileExplorerModal
        visible={discExecutablePickerOpen}
        onClose={handleDiscExecutablePickerClose}
        onSelect={handleDiscExecutablePicked}
        title={t("add_executable_option")}
        initialPath={execPickerInitialPath}
        filters={execPickerFilters}
      />
    </>
  );
}
