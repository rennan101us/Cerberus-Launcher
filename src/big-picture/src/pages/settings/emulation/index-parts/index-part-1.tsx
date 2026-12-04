import { AlertIcon, ChevronRightIcon, GearIcon } from "@primer/octicons-react";
import type { EmulatorSystem } from "@types";
import cn from "classnames";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FocusOverrides } from "../../../../services";
import { FocusItem } from "../../../../components";
import { formatRelative } from "../shared";

export interface SettingsSectionProps {
  className?: string;
}

export type EmulationView =
  | { kind: "grid" }
  | { kind: "detail"; system: EmulatorSystem }
  | { kind: "retroarch" };

export type EmulationCardKey = EmulatorSystem | "retroarch";

export interface ConsoleCardProps {
  art: string;
  title: string;
  emulatorName: string;
  detectedVersion: string | null;
  executablePath: string | null;
  romFoldersCount: number;
  totalFiles: number;
  lastScanAt: number | null;
  checkExecutable: () => Promise<{ exists: boolean }>;
  focusId: string;
  navigationOverrides?: FocusOverrides;
  onOpen: () => void;
}

export function ConsoleCard({
  art,
  title,
  emulatorName,
  detectedVersion,
  executablePath,
  romFoldersCount,
  totalFiles,
  lastScanAt,
  checkExecutable,
  focusId,
  navigationOverrides,
  onOpen,
}: Readonly<ConsoleCardProps>) {
  const { t } = useTranslation("settings");
  const [executableExists, setExecutableExists] = useState(true);

  useEffect(() => {
    let cancelled = false;

    if (!executablePath) {
      setExecutableExists(false);
      return undefined;
    }

    void checkExecutable()
      .then(({ exists }) => {
        if (!cancelled) setExecutableExists(exists);
      })
      .catch(() => {
        if (!cancelled) setExecutableExists(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [executablePath]);

  const isConfigured = executablePath !== null;
  const pathMissing = isConfigured && !executableExists;
  const hasRomFolders = romFoldersCount > 0;
  const hasRoms = hasRomFolders && totalFiles > 0;
  const isReady = isConfigured && executableExists && hasRomFolders;
  const relative = formatRelative(lastScanAt);

  return (
    <FocusItem id={focusId} navigationOverrides={navigationOverrides} asChild>
      <button
        type="button"
        className={cn("console-card", {
          "console-card--unconfigured": !isConfigured,
        })}
        onClick={onOpen}
      >
        <img
          src={art}
          alt=""
          className="console-card__art"
          aria-hidden="true"
        />

        <div className="console-card__heading">
          <h3 className="console-card__title">{title}</h3>
          <div className="console-card__subline">
            <span className="console-card__emulator">{emulatorName}</span>
            {detectedVersion ? (
              <>
                <span className="console-card__dot" />
                <span
                  className="console-card__version"
                  title={`v${detectedVersion}`}
                >
                  v{detectedVersion}
                </span>
              </>
            ) : null}
          </div>
        </div>

        <div className="console-card__body">
          {isConfigured && executableExists && hasRoms ? (
            <div className="console-card__stats">
              <div className="console-card__stat-row">
                <span className="console-card__stat-dot" />
                <span className="console-card__stat-number">{totalFiles}</span>
                <span className="console-card__stat-label">
                  {t("games_found_other", { count: totalFiles })
                    .replace(`${totalFiles}`, "")
                    .trim()}
                </span>
              </div>
              <p className="console-card__last-scan">
                {t("last_scan_relative", { value: relative })}
              </p>
            </div>
          ) : null}

          {isConfigured && executableExists && !hasRoms ? (
            <div className="console-card__hint-box">
              <div className="console-card__hint-title">
                <AlertIcon size={14} />
                <span>{t("not_detected")}</span>
              </div>
              <p className="console-card__hint-text">
                {t("no_rom_folder_hint", { system: title })}
              </p>
            </div>
          ) : null}

          {pathMissing ? (
            <div className="console-card__hint-box">
              <div className="console-card__hint-title">
                <AlertIcon size={14} />
                <span>{t("executable_missing")}</span>
              </div>
              <p className="console-card__hint-text">
                {t("executable_missing_hint", { name: emulatorName })}
              </p>
            </div>
          ) : null}

          {!isConfigured ? (
            <div className="console-card__hint-box">
              <div className="console-card__hint-title">
                <AlertIcon size={14} />
                <span>{t("setup_required")}</span>
              </div>
              <p className="console-card__hint-text">
                {t("setup_required_hint", { system: title })}
              </p>
            </div>
          ) : null}
        </div>

        <div className="console-card__divider" />

        <div className="console-card__footer">
          <span
            className={cn("console-card__chip", {
              "console-card__chip--ready": isReady,
              "console-card__chip--warn": !isReady,
            })}
          >
            <span className="console-card__chip-dot" />
            {isReady ? t("ready_to_play") : t("setup_needed")}
          </span>

          <span className="console-card__cta">
            <GearIcon size={14} />
            <span>
              {isConfigured ? t("configure_emulator") : t("start_setup")}
            </span>
            <ChevronRightIcon size={12} />
          </span>
        </div>
      </button>
    </FocusItem>
  );
}
