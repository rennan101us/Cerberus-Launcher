import { Trans, useTranslation } from "react-i18next";
import { type ReactNode, useEffect, useState } from "react";
import { Button, TextField } from "@renderer/components";
import SteamLogo from "@renderer/assets/steam-logo.svg?react";
import { FileIcon } from "@primer/octicons-react";
import { HardDrive, X, FolderOpen } from "lucide-react";
import { fmt, supportsTrackingExecutables, isBatchExecutable, SteamPlaytimeSection, formatETA } from "./general-section-part-3";
import { ButtonLabel } from "./general-section-part-1";
import { ClassicsDiscSection } from "./general-section-part-2";
import type { GeneralSettingsSectionProps } from "./general-section-part-3";

export function GeneralSettingsSection({
  game,
  gameTitle,
  launchOptions,
  updatingGameTitle,
  creatingSteamShortcut,
  shouldShowCreateStartMenuShortcut,
  shouldShowWinePrefixConfiguration,
  loadingSaveFolder,
  saveFolderPath,
  steamShortcutExists,
  onChangeExecutableLocation,
  onClearExecutablePath,
  onOpenGameExecutablePath,
  onAddTrackingExecutable = () => {},
  onRemoveTrackingExecutable = () => {},
  onOpenSaveFolder,
  onCreateShortcut,
  onCreateSteamShortcut,
  onDeleteSteamShortcut,
  onChangeGameTitle,
  onBlurGameTitle,
  onResetGameTitle,
  onChangeLaunchOptions,
  onBlurLaunchOptions,
  onClearLaunchOptions,
  onToggleHydraPlaytimeEnabled,
  isNonSteamExecutable,
  isTransferring,
  transferProgress,
  drives,
  onStartTransfer,
  onCancelDriveSelection,
  transferSpeed = 0,
  transferETA = 0,
  showCancelConfirm = false,
  onShowCancelConfirm = () => {},
  onHideCancelConfirm = () => {},
  onConfirmCancelTransfer = () => {},
  showTitleSection = true,
  showExecutableSection = true,
  showTransferSection = true,
  showShortcutsSection = true,
  showLaunchOptionsSection = true,
  showSteamPlaytimeSection = true,
  showSwitchLocationsSection = false,
}: Readonly<GeneralSettingsSectionProps>) {
  const { t } = useTranslation("game_details");

  const [selectedDrive, setSelectedDrive] = useState<string | null>(null);
  const [customPath, setCustomPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const isSteamImport =
    (game.shop === "steam" && game.hasActiveSteamImport) ||
    (game.shop === "epic" && game.hasActiveEpicImport);

  const gameSize = game.installedSizeInBytes ?? 0;
  const progressPercent = Math.round(transferProgress * 100);
  const transferredBytes = gameSize * transferProgress;
  const hasShortcutLaunchTarget =
    Boolean(game.executablePath) ||
    (game.shop === "launchbox" &&
      Boolean(game.discs?.some((disc) => disc.path)));
  const transferGameLabel =
    gameSize > 0 ? `${game.title} (${fmt(gameSize)})` : game.title;
  let steamShortcutButton: ReactNode = null;

  if (game.shop !== "custom") {
    if (steamShortcutExists) {
      steamShortcutButton = (
        <Button
          onClick={onDeleteSteamShortcut}
          theme="danger"
          disabled={creatingSteamShortcut}
          title={t("delete_steam_shortcut")}
        >
          <SteamLogo />
          <ButtonLabel>{t("delete_steam_shortcut")}</ButtonLabel>
        </Button>
      );
    } else if (hasShortcutLaunchTarget) {
      steamShortcutButton = (
        <Button
          onClick={onCreateSteamShortcut}
          theme="outline"
          disabled={creatingSteamShortcut}
          title={t("steam_shortcut_short")}
        >
          <SteamLogo />
          <ButtonLabel>{t("steam_shortcut_short")}</ButtonLabel>
        </Button>
      );
    }
  }

  useEffect(() => {
    if (!isTransferring) return;
    console.log(
      "Transfer progress update:",
      `${Math.round(transferProgress * 100)}%`
    );
  }, [isTransferring, transferProgress]);

  const handleStartTransfer = async () => {
    let fullDest: string;
    const platform = window.electron.platform;
    const pathSeparator = platform === "win32" ? String.fromCharCode(92) : "/";

    if (selectedDrive !== null) {
      const normalizedDrive =
        selectedDrive.length > 1 && selectedDrive.endsWith(pathSeparator)
          ? selectedDrive.slice(0, -1)
          : selectedDrive;
      fullDest = `${normalizedDrive}${pathSeparator}Cerberus Games`;
    } else if (customPath.trim()) {
      fullDest = customPath.trim();
    } else {
      setError(t("select_destination"));
      return;
    }

    setError(null);
    setIsPreparing(true);

    try {
      await onStartTransfer(fullDest);
      setSelectedDrive(null);
      setCustomPath("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("transfer_failed"));
    } finally {
      setIsPreparing(false);
    }
  };

  const handleBrowse = async () => {
    const res = await window.electron.showOpenDialog({
      properties: ["openDirectory"],
    });
    if (!res.canceled && res.filePaths[0]) {
      setCustomPath(res.filePaths[0]);
      setSelectedDrive(null);
      setError(null);
    }
  };

  const handleCancelSelector = () => {
    setSelectedDrive(null);
    setCustomPath("");
    setError(null);
    onCancelDriveSelection();
  };

  const effectiveDest = selectedDrive || customPath.trim();

  return (
    <>
      {/* Title */}
      {showTitleSection && (
        <div className="game-options-modal__section">
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            <TextField
              label={t("edit_game_modal_title")}
              placeholder={t("edit_game_modal_enter_title")}
              value={gameTitle}
              onChange={onChangeGameTitle}
              onBlur={() => void onBlurGameTitle()}
              theme="dark"
              disabled={updatingGameTitle}
              style={{ flex: 1 }}
            />
            <Button
              onClick={onResetGameTitle}
              theme="outline"
              disabled={updatingGameTitle}
            >
              {t("clear")}
            </Button>
          </div>
        </div>
      )}

      {/* Classics disc selector (replaces executable for launchbox games) */}
      {showExecutableSection && game.shop === "launchbox" && (
        <ClassicsDiscSection game={game} />
      )}

      {/* Executable */}
      {showExecutableSection && game.shop !== "launchbox" && (
        <div className="game-options-modal__section">
          <div className="game-options-modal__header">
            <h2>{t("executable_section_title")}</h2>
            <h4 className="game-options-modal__header-description">
              {t("executable_section_description")}
            </h4>
          </div>

          <div className="game-options-modal__executable-field">
            <TextField
              value={game.executablePath || ""}
              readOnly
              theme="dark"
              disabled
              placeholder={t("no_executable_selected")}
              rightContent={
                <>
                  <Button
                    type="button"
                    theme="outline"
                    onClick={onChangeExecutableLocation}
                  >
                    <FileIcon />
                    {t("select_executable")}
                  </Button>
                  {game.executablePath && (
                    <Button onClick={onClearExecutablePath} theme="outline">
                      {t("clear")}
                    </Button>
                  )}
                </>
              }
            />

            <div className="game-options-modal__executable-field-buttons">
              {game.executablePath && (
                <Button
                  type="button"
                  theme="outline"
                  onClick={onOpenGameExecutablePath}
                >
                  <FolderOpen size={14} />
                  {t("open_folder")}
                </Button>
              )}
              {game.shop !== "custom" &&
                window.electron.platform === "win32" && (
                  <Button
                    type="button"
                    theme="outline"
                    onClick={onOpenSaveFolder}
                    disabled={loadingSaveFolder || !saveFolderPath}
                  >
                    <HardDrive size={14} />
                    {loadingSaveFolder
                      ? t("searching_save_folder")
                      : saveFolderPath
                        ? t("open_save_folder")
                        : t("no_save_folder_found")}
                  </Button>
                )}
            </div>
          </div>

          {supportsTrackingExecutables(game.executablePath) && (
            <div className="game-options-modal__tracking-executable">
              {isBatchExecutable(game.executablePath) && (
                <p className="game-options-modal__warning">
                  {t("bat_tracking_warning")}
                </p>
              )}

              {(game.trackingExecutablePaths ?? []).map(
                (trackingPath, index) => (
                  <TextField
                    key={trackingPath}
                    value={trackingPath}
                    readOnly
                    theme="dark"
                    disabled
                    rightContent={
                      <Button
                        type="button"
                        theme="outline"
                        onClick={() => onRemoveTrackingExecutable(index)}
                      >
                        {t("clear")}
                      </Button>
                    }
                  />
                )
              )}

              {(game.trackingExecutablePaths?.length ?? 0) < 2 && (
                <div className="game-options-modal__executable-field-buttons">
                  <Button
                    type="button"
                    theme="outline"
                    onClick={onAddTrackingExecutable}
                  >
                    <FileIcon />
                    {t("add_tracking_executable")}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showSteamPlaytimeSection && isSteamImport && (
        <SteamPlaytimeSection
          enableHydraPlaytimeTracking={game.enableHydraPlaytimeTracking}
          isNonSteamExecutable={
            game.shop === "epic" ? false : isNonSteamExecutable
          }
          source={game.shop === "epic" ? "epic" : "steam"}
          onToggleHydraPlaytimeEnabled={onToggleHydraPlaytimeEnabled}
        />
      )}

      {/* Drive Selector */}
      {showTransferSection && game.executablePath && !isTransferring && (
        <div className="game-options-modal__section">
          <div className="game-options-modal__header">
            <h2>{t("transfer_game")}</h2>
            <h4 className="game-options-modal__header-description">
              {t("transfer_game_description", { game: transferGameLabel })}
            </h4>
          </div>

          <div className="drive-selector">
            {drives.length > 0 && (
              <div className="drive-selector__list">
                <div className="drive-selector__list-title">
                  {t("transfer_available_drives")}
                </div>
                {drives.map((drive) => {
                  const hasSufficientSpace = drive.free >= gameSize;
                  const hasInsufficientSpace = !hasSufficientSpace;
                  const isSelected =
                    selectedDrive === drive.root && !customPath;
                  const usedPct = Math.round(
                    ((drive.total - drive.free) / drive.total) * 100
                  );
                  const gamePct =
                    gameSize > 0
                      ? Math.min((gameSize / drive.total) * 100, 100 - usedPct)
                      : 0;

                  return (
                    <button
                      key={drive.root}
                      type="button"
                      className={`drive-card ${isSelected ? "drive-card--selected" : ""} ${hasInsufficientSpace ? "drive-card--nospace" : ""}`}
                      onClick={() => {
                        if (hasInsufficientSpace) return;
                        setSelectedDrive(drive.root);
                        setCustomPath("");
                        setError(null);
                      }}
                      disabled={hasInsufficientSpace}
                    >
                      <HardDrive size={18} className="drive-card__icon" />
                      <div className="drive-card__body">
                        <div className="drive-card__top">
                          <span className="drive-card__label">
                            {drive.label || drive.root}
                          </span>
                          <span
                            className={`drive-card__space ${hasInsufficientSpace ? "drive-card__space--error" : ""}`}
                          >
                            {fmt(drive.free)} {t("transfer_free")} /{" "}
                            {fmt(drive.total)}
                          </span>
                        </div>
                        <div className="drive-card__bar">
                          <div
                            className="drive-card__bar-used"
                            style={{ width: `${usedPct}%` }}
                          />
                          {gamePct > 0 && (
                            <div
                              className="drive-card__bar-game"
                              style={{
                                width: `${gamePct}%`,
                                left: `${usedPct}%`,
                              }}
                            />
                          )}
                        </div>
                      </div>
                      {hasInsufficientSpace && (
                        <span className="drive-card__tag">
                          {t("transfer_insufficient_space")}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="drive-selector__custom">
              <div className="drive-selector__path-row">
                <TextField
                  value={customPath}
                  onChange={(e) => {
                    setCustomPath(e.target.value);
                    setSelectedDrive(null);
                    setError(null);
                  }}
                  placeholder={t("transfer_destination_placeholder")}
                  theme="dark"
                />
                <Button type="button" theme="outline" onClick={handleBrowse}>
                  <FolderOpen size={14} />
                  {t("transfer_browse")}
                </Button>
              </div>
              {error && <p className="drive-selector__error">{error}</p>}
            </div>

            <div className="drive-selector__actions">
              <Button
                type="button"
                theme="outline"
                onClick={handleCancelSelector}
              >
                {t("clear")}
              </Button>
              <Button
                type="button"
                theme="danger"
                onClick={handleStartTransfer}
                disabled={!effectiveDest || isPreparing}
              >
                {isPreparing ? t("transfer_preparing") : t("start_transfer")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Progress */}
      {showTransferSection && isTransferring && (
        <div className="game-options-modal__section">
          <div className="game-options-modal__header">
            <h2>{t("transfer_game")}</h2>
          </div>

          <div className="transfer-progress">
            <div className="transfer-progress__header">
              <div className="transfer-progress__title">
                <span>{t("transfer_moving_files")}</span>
              </div>
              <span className="transfer-progress__pct">{progressPercent}%</span>
            </div>

            <div className="transfer-progress__track">
              <div
                className="transfer-progress__fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="transfer-progress__stats">
              <span className="transfer-progress__size">
                {fmt(transferredBytes)} / {fmt(gameSize)}
              </span>
              <span className="transfer-progress__speed">
                {transferSpeed > 0 ? (
                  <>
                    {transferSpeed.toFixed(1)} {t("transfer_speed_unit")}
                    {transferETA > 0 &&
                      ` • ${t("transfer_eta_label", { eta: formatETA(transferETA) })}`}
                  </>
                ) : (
                  t("transfer_calculating")
                )}
              </span>
            </div>

            <div className="transfer-progress__actions">
              <Button
                type="button"
                theme="danger"
                onClick={onShowCancelConfirm}
              >
                <X size={12} />
                {t("transfer_cancel_button")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {showTransferSection && showCancelConfirm && (
        <div className="cancel-confirm-overlay">
          <div className="cancel-confirm-modal">
            <h4>{t("transfer_cancel_title")}</h4>
            <p>{t("transfer_cancel_description")}</p>
            <div className="cancel-confirm-actions">
              <Button theme="outline" onClick={onHideCancelConfirm}>
                {t("transfer_continue")}
              </Button>
              <Button theme="danger" onClick={onConfirmCancelTransfer}>
                {t("transfer_cancel_confirm")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Switch 1 & 2 Local Paths */}
      {showSwitchLocationsSection && (
        <div className="game-options-modal__section">
          <div className="game-options-modal__header">
            <h2>Locais do Switch 1 &amp; 2</h2>
            <h4 className="game-options-modal__header-description">
              Caminhos locais da ROM e dos builds gerados pelo NxNative /
              Nx2Android.
            </h4>
          </div>
          {[
            { label: "Pasta da ROM / Dump", targetPath: game.switchRomPath },
            {
              label: "App macOS (.app)",
              targetPath: game.switchPortedAppPath || game.executablePath,
            },
            {
              label: "Pacote iOS / iPadOS (.ipa)",
              targetPath: game.switchPortedIpaPath,
            },
            {
              label: "Pacote Android (.apk)",
              targetPath: game.switchPortedApkPath,
            },
          ].map(({ label, targetPath }) => (
            <div key={label} style={{ marginBottom: 12 }}>
              <TextField
                label={label}
                value={targetPath || "Não configurado / Não portado"}
                readOnly
                theme="dark"
                rightContent={
                  targetPath ? (
                    <Button
                      type="button"
                      theme="outline"
                      onClick={() =>
                        void window.electron.nxRevealInFinder(targetPath)
                      }
                    >
                      <FolderOpen size={14} />
                      Revelar
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ))}
        </div>
      )}

      {/* Shortcuts */}
      {showShortcutsSection &&
        (hasShortcutLaunchTarget || steamShortcutExists) && (
          <div className="game-options-modal__section">
            <div className="game-options-modal__header">
              <h2>{t("shortcuts_section_title")}</h2>
              <h4 className="game-options-modal__header-description">
                {t("shortcuts_section_description")}
              </h4>
            </div>
            <div className="game-options-modal__row">
              {hasShortcutLaunchTarget && (
                <Button
                  onClick={() => onCreateShortcut("desktop")}
                  theme="outline"
                  title={t("create_shortcut")}
                >
                  <ButtonLabel>{t("create_shortcut")}</ButtonLabel>
                </Button>
              )}
              {steamShortcutButton}
              {hasShortcutLaunchTarget && shouldShowCreateStartMenuShortcut && (
                <Button
                  onClick={() => onCreateShortcut("start_menu")}
                  theme="outline"
                  title={t("create_start_menu_shortcut")}
                >
                  <ButtonLabel>{t("create_start_menu_shortcut")}</ButtonLabel>
                </Button>
              )}
            </div>
          </div>
        )}

      {/* Launch options */}
      {showLaunchOptionsSection && (
        <div className="game-options-modal__launch-options">
          <div className="game-options-modal__header">
            <h2>{t("launch_options")}</h2>
            <h4 className="game-options-modal__header-description">
              {shouldShowWinePrefixConfiguration ? (
                <Trans
                  i18nKey="launch_options_description_linux"
                  ns="game_details"
                  defaults="Add game launch arguments, or use <code>%command%</code> to wrap the launch command."
                  components={{
                    code: <code className="game-options-modal__inline-code" />,
                  }}
                />
              ) : (
                t("launch_options_description")
              )}
            </h4>
          </div>
          <TextField
            value={launchOptions}
            theme="dark"
            placeholder={t("launch_options_placeholder")}
            onChange={onChangeLaunchOptions}
            onBlur={onBlurLaunchOptions}
            rightContent={
              game.launchOptions && (
                <Button onClick={onClearLaunchOptions} theme="outline">
                  {t("clear")}
                </Button>
              )
            }
          />
        </div>
      )}
    </>
  );
}
