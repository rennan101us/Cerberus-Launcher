import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AppUpdaterEvent } from "@types";
import { Button } from "../../components/common";
import { SettingsSection } from "./settings-section";
import "./about.scss";

const GITHUB_REPO_URL = "https://github.com/rennan101us/Cerberus-Launcher";
const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;

type UpdateStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "up-to-date"; currentVersion: string }
  | { state: "available"; version: string; releaseUrl?: string }
  | { state: "downloading"; percent: number }
  | { state: "downloaded"; version?: string }
  | { state: "error"; message: string };

export function AboutSettingsSection({
  className,
}: Readonly<{ className?: string }>) {
  const { t } = useTranslation("settings");
  const [appVersion, setAppVersion] = useState<string>("—");
  const [status, setStatus] = useState<UpdateStatus>({ state: "idle" });

  useEffect(() => {
    void globalThis.window.electron
      .getVersion()
      .then((v) => setAppVersion(v))
      .catch(() => {});

    const unsubscribe = globalThis.window.electron.onAutoUpdaterEvent(
      (event: AppUpdaterEvent) => {
        if (event.type === "checking") {
          setStatus({ state: "checking" });
        } else if (event.type === "update-not-available") {
          setStatus({
            state: "up-to-date",
            currentVersion: event.currentVersion,
          });
        } else if (event.type === "update-available") {
          setStatus({
            state: "available",
            version: event.info.version,
            releaseUrl: event.info.releaseUrl,
          });
        } else if (event.type === "download-progress") {
          setStatus({ state: "downloading", percent: event.percent });
        } else if (event.type === "update-downloaded") {
          setStatus({ state: "downloaded", version: event.version });
        } else if (event.type === "error") {
          setStatus({ state: "error", message: event.message });
        }
      }
    );

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  const handleCheckUpdates = () => {
    setStatus({ state: "checking" });
    void globalThis.window.electron.checkForUpdates();
  };

  const handleInstallUpdate = () => {
    void globalThis.window.electron.restartAndInstallUpdate();
  };

  const handleOpenExternal = (url: string) => {
    void globalThis.window.electron.openExternal(url);
  };

  const statusText = (() => {
    switch (status.state) {
      case "checking":
        return t("checking_for_updates", "Checking GitHub Releases for updates…");
      case "up-to-date":
        return t(
          "up_to_date",
          `You are on the latest version (v${status.currentVersion}).`
        );
      case "available":
        return t(
          "update_available",
          `New version v${status.version} available — downloading…`
        );
      case "downloading":
        return t(
          "downloading_update",
          `Downloading update from GitHub… ${status.percent}%`
        );
      case "downloaded":
        return t(
          "update_ready",
          `Update ${status.version ? `v${status.version} ` : ""}downloaded and ready to install.`
        );
      case "error":
        return t("update_error", `Update check failed: ${status.message}`);
      default:
        return null;
    }
  })();

  return (
    <div
      className={
        className
          ? `about-settings-section ${className}`
          : "about-settings-section"
      }
    >
      <SettingsSection
        title={t("about_cerberus", "About Cerberus Launcher")}
        description={t(
          "about_cerberus_description",
          "Local-first, controller-first Big Picture game launcher for macOS Apple Silicon."
        )}
      >
        <div className="about-settings-section__card">
          <div className="about-settings-section__meta-row">
            <span>{t("current_version", "Version")}</span>
            <span className="about-settings-section__meta-value">
              v{appVersion}
            </span>
          </div>
          <div className="about-settings-section__meta-row">
            <span>{t("license", "License")}</span>
            <span className="about-settings-section__meta-value">MIT</span>
          </div>
          <div className="about-settings-section__meta-row">
            <span>{t("repository", "GitHub")}</span>
            <span className="about-settings-section__meta-value">
              rennan101us/Cerberus-Launcher
            </span>
          </div>

          {statusText ? (
            <div className="about-settings-section__status">{statusText}</div>
          ) : null}

          {status.state === "downloading" ? (
            <div className="about-settings-section__progress-bar">
              <div
                className="about-settings-section__progress-fill"
                style={{ width: `${status.percent}%` }}
              />
            </div>
          ) : null}

          <div className="about-settings-section__actions">
            {status.state === "downloaded" ? (
              <Button
                variant="primary"
                onClick={handleInstallUpdate}
                data-focus-id="settings-about-install-update"
              >
                {t("restart_and_install", "Restart & Install Update")}
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={handleCheckUpdates}
                disabled={
                  status.state === "checking" || status.state === "downloading"
                }
                data-focus-id="settings-about-check-updates"
              >
                {t("check_for_updates", "Check for Updates")}
              </Button>
            )}

            <Button
              variant="secondary"
              onClick={() => handleOpenExternal(GITHUB_RELEASES_URL)}
              data-focus-id="settings-about-open-releases"
            >
              {t("view_releases", "GitHub Releases")}
            </Button>

            <Button
              variant="secondary"
              onClick={() => handleOpenExternal(GITHUB_REPO_URL)}
              data-focus-id="settings-about-open-repo"
            >
              {t("view_source", "Source Code")}
            </Button>
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}
