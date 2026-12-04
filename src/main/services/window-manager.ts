import { gamesSublevel } from "@main/level";
import { launchGame } from "@main/helpers";
import { isInstallerExecutableName } from "@main/helpers/find-game-installer";
import trayIconDark from "@resources/tray-icon-dark.png?asset";
import trayIcon from "@resources/tray-icon.png?asset";
import trayIconTemplate from "@resources/tray-icon-template.png?asset";
import { Menu, MenuItem, MenuItemConstructorOptions, Tray, app, nativeImage, nativeTheme } from "electron";
import { t } from "i18next";
import { orderBy } from "lodash-es";
import { existsSync, readFileSync } from "node:fs";
import type { GameShop } from "@types";
import { logger } from "./logger";
import { UpdateManager } from "./update-manager";
import { WindowManagerLayer7 } from "./window-manager/wm-layer-7";
export * from "./window-manager/wm-shared";

const CLOUD_OR_MANAGED_TRAY_SHOPS = new Set<GameShop>([
  "epic",
  "xbox",
  "luna",
  "geforce_now",
  "launchbox",
  "switch1",
  "switch2",
]);

export class WindowManager extends WindowManagerLayer7 {
  public static async createSystemTray(language: string) {
    let tray: Tray;

    if (process.platform === "darwin") {
      const macIcon = nativeImage.createEmpty();
      macIcon.addRepresentation({
        scaleFactor: 2,
        buffer: readFileSync(trayIconTemplate),
      });
      tray = new Tray(macIcon);
    } else if (process.platform === "win32") {
      const getWindowsTrayIcon = () =>
        nativeTheme.shouldUseDarkColorsForSystemIntegratedUI
          ? trayIcon
          : trayIconDark;

      tray = new Tray(getWindowsTrayIcon());

      nativeTheme.on("updated", () => {
        tray.setImage(getWindowsTrayIcon());
      });
    } else {
      tray = new Tray(trayIcon);
    }

    const updateSystemTray = async () => {
      const games = await gamesSublevel
        .values()
        .all()
        .then((games) => {
          const filteredGames = games.filter((game) => {
            if (game.isDeleted || !game.lastTimePlayed) return false;
            if (CLOUD_OR_MANAGED_TRAY_SHOPS.has(game.shop)) return true;
            const exe = game.executablePath?.trim() ?? "";
            if (!exe || isInstallerExecutableName(exe)) return false;
            return existsSync(exe);
          });

          const sortedGames = orderBy(filteredGames, "lastTimePlayed", "desc");

          return sortedGames.slice(0, 6);
        });

      const recentlyPlayedGames: Array<MenuItemConstructorOptions | MenuItem> =
        games.map((game) => ({
          label:
            game.title.length > 24 ? `${game.title.slice(0, 24)}…` : game.title,
          type: "normal",
          click: async () => {
            try {
              await launchGame({
                shop: game.shop,
                objectId: game.objectId,
                executablePath: game.executablePath ?? "",
                launchOptions: game.launchOptions ?? null,
              });
            } catch (error) {
              logger.error(
                `[SystemTray] Failed to launch game ${game.shop}:${game.objectId}:`,
                error
              );
            }
          },
        }));

      const openSettingsAbout = () => {
        if (this.mainWindow) {
          this.mainWindow.show();
        } else {
          this.createMainWindow();
        }
        this.redirect("/settings?tab=about");
      };

      const contextMenu = Menu.buildFromTemplate([
        {
          label: t("open", {
            ns: "system_tray",
            lng: language,
          }),
          type: "normal",
          click: () => {
            if (this.mainWindow) {
              this.mainWindow.show();
            } else {
              this.createMainWindow();
            }
          },
        },
        ...(recentlyPlayedGames.length > 0
          ? [{ type: "separator" as const }, ...recentlyPlayedGames]
          : []),
        {
          type: "separator",
        },
        {
          label: t("check_for_updates", {
            ns: "system_tray",
            lng: language,
            defaultValue: "Check for Updates",
          }),
          type: "normal",
          click: () => {
            openSettingsAbout();
            void UpdateManager.checkForUpdates();
          },
        },
        {
          label: t("about", {
            ns: "system_tray",
            lng: language,
            defaultValue: `About Cerberus (v${app.getVersion()})`,
          }),
          type: "normal",
          click: () => {
            openSettingsAbout();
          },
        },
        {
          type: "separator",
        },
        {
          label: t("quit", {
            ns: "system_tray",
            lng: language,
          }),
          type: "normal",
          click: () => app.quit(),
        },
      ]);

      if (process.platform === "linux") {
        tray.setContextMenu(contextMenu);
      }

      return contextMenu;
    };

    const showContextMenu = async () => {
      const contextMenu = await updateSystemTray();
      tray.popUpContextMenu(contextMenu);
    };

    tray.setToolTip("Cerberus");

    if (process.platform === "win32") {
      await updateSystemTray();

      tray.addListener("double-click", () => {
        if (this.mainWindow) {
          this.mainWindow.show();
        } else {
          this.createMainWindow();
        }
      });

      tray.addListener("right-click", showContextMenu);
    } else if (process.platform === "linux") {
      await updateSystemTray();

      tray.addListener("click", () => {
        if (this.mainWindow) {
          this.mainWindow.show();
        } else {
          this.createMainWindow();
        }
      });

      tray.addListener("right-click", showContextMenu);
    } else {
      tray.addListener("click", showContextMenu);
      tray.addListener("right-click", showContextMenu);
    }
  }
}
