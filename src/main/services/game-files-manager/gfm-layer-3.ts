import { isInstallerExecutableName } from "@main/helpers/find-game-installer";
import { updateGameExecutablePath } from "@main/helpers/update-executable-path";
import { runAchievementMetadataExport } from "@main/services/achievements/metadata-export";
import { db, levelKeys } from "@main/level";
import { removeSymbolsFromName } from "@shared";
import type { UserPreferences } from "@types";
import createDesktopShortcut from "create-desktop-shortcuts";
import fs from "node:fs";
import path from "node:path";
import { logger } from "../logger";
import { buildRunDeepLink } from "@main/helpers/cerberus-deep-link";
import { getWindowsVbsPath } from "@main/helpers/shortcut-launch";
import { SystemPath } from "../system-path";
import { WindowManager } from "../window-manager";
import { runAutomaticCloudSaveSync } from "../cloud-save";
import { updateGameRecord } from "../game-record-updater";
import { GameFilesManagerLayer2 } from "./gfm-layer-2";

export class GameFilesManagerLayer3 extends GameFilesManagerLayer2 {
  protected deleteShortcutIfExists(shortcutPath: string) {
    try {
      if (fs.existsSync(shortcutPath)) {
        fs.unlinkSync(shortcutPath);
      }
    } catch (error) {
      logger.warn(
        `[GameFilesManager] Failed to delete existing shortcut: ${shortcutPath}`,
        error
      );
    }
  }

  protected createUrlShortcut(
    shortcutPath: string,
    url: string,
    iconPath?: string | null
  ): boolean {
    try {
      fs.mkdirSync(path.dirname(shortcutPath), { recursive: true });

      if (fs.existsSync(shortcutPath)) {
        fs.unlinkSync(shortcutPath);
      }

      let content = `[InternetShortcut]\nURL=${url}\n`;

      if (iconPath) {
        content += `IconFile=${iconPath}\nIconIndex=0\n`;
      }

      fs.writeFileSync(shortcutPath, content);
      return true;
    } catch (error) {
      logger.error(
        `[GameFilesManager] Failed to create URL shortcut: ${this.objectId}`,
        error
      );
      return false;
    }
  }

  protected createWindowsShortcut(
    shortcutName: string,
    outputPath: string,
    deepLink: string,
    iconPath?: string | null
  ): boolean {
    fs.mkdirSync(outputPath, { recursive: true });

    const linkPath = path.join(outputPath, `${shortcutName}.lnk`);
    const urlPath = path.join(outputPath, `${shortcutName}.url`);

    this.deleteShortcutIfExists(linkPath);
    this.deleteShortcutIfExists(urlPath);

    const windowVbsPath = getWindowsVbsPath();

    const nativeShortcutCreated = createDesktopShortcut({
      windows: {
        filePath: process.execPath,
        arguments: deepLink,
        name: shortcutName,
        outputPath,
        icon: iconPath ?? process.execPath,
        VBScriptPath: windowVbsPath,
      },
    });

    if (nativeShortcutCreated) {
      return true;
    }

    return this.createUrlShortcut(
      urlPath,
      deepLink,
      iconPath ?? process.execPath
    );
  }

  protected async createDesktopShortcutForGame(gameTitle: string): Promise<void> {
    try {
      const supportsShortcutPref =
        process.platform === "win32" || process.platform === "linux";

      if (supportsShortcutPref) {
        const userPreferences = await db.get<string, UserPreferences | null>(
          levelKeys.userPreferences,
          { valueEncoding: "json" }
        );

        const shouldCreateDownloadShortcuts =
          userPreferences?.createStartMenuShortcut ?? true;

        if (!shouldCreateDownloadShortcuts) {
          return;
        }
      }

      const shortcutName =
        removeSymbolsFromName(gameTitle).trim() || this.objectId;
      const deepLink = buildRunDeepLink(this.shop, this.objectId);
      const shortcutArguments = this.getShortcutArguments(deepLink);
      const iconPath = await this.downloadGameIcon();

      if (process.platform === "win32") {
        const desktopSuccess = this.createWindowsShortcut(
          shortcutName,
          SystemPath.getPath("desktop"),
          deepLink,
          iconPath
        );

        if (desktopSuccess) {
          logger.info(
            `[GameFilesManager] Created desktop shortcut for ${this.objectId}`
          );
        }

        const startMenuPath = path.join(
          SystemPath.getPath("appData"),
          "Microsoft",
          "Windows",
          "Start Menu",
          "Programs"
        );

        const startMenuSuccess = this.createWindowsShortcut(
          shortcutName,
          startMenuPath,
          deepLink,
          iconPath
        );

        if (startMenuSuccess) {
          logger.info(
            `[GameFilesManager] Created Start Menu shortcut for ${this.objectId}`
          );
        }
      } else {
        const windowVbsPath = getWindowsVbsPath();

        const options = {
          filePath: process.execPath,
          arguments: shortcutArguments,
          name: shortcutName,
          outputPath: SystemPath.getPath("desktop"),
          icon: iconPath ?? undefined,
        };

        const desktopSuccess = createDesktopShortcut({
          windows: { ...options, VBScriptPath: windowVbsPath },
          linux: options,
          osx: options,
        });

        if (desktopSuccess) {
          logger.info(
            `[GameFilesManager] Created desktop shortcut for ${this.objectId}`
          );
        }
      }
    } catch (err) {
      logger.error(
        `[GameFilesManager] Error creating desktop shortcut: ${this.objectId}`,
        err
      );
    }
  }

  protected async bindExecutable(
    executablePath: string,
    options?: { overwrite?: boolean }
  ): Promise<boolean> {
    if (isInstallerExecutableName(executablePath)) {
      logger.warn(
        `[GameFilesManager] Refusing to bind installer executable as game executable: ${executablePath}`
      );
      return false;
    }

    let bound = false;

    const updatedGame = await updateGameRecord(this.gameKey, (current) => {
      const canOverwrite =
        options?.overwrite === true ||
        !current.executablePath ||
        isInstallerExecutableName(current.executablePath) ||
        !fs.existsSync(current.executablePath);

      if (!canOverwrite) return {};

      bound = true;
      return updateGameExecutablePath(current, executablePath);
    });

    if (!updatedGame) return false;
    if (!bound) return Boolean(updatedGame.executablePath);

    logger.info(
      `[GameFilesManager] Auto-detected executable for ${this.objectId}: ${executablePath}`
    );

    void runAutomaticCloudSaveSync(
      this.objectId,
      this.shop,
      "environment-changed"
    );

    void runAchievementMetadataExport(this.gameKey, updatedGame);

    WindowManager.sendToAppWindows("on-library-batch-complete");

    await this.createDesktopShortcutForGame(updatedGame.title);
    return true;
  }
}
