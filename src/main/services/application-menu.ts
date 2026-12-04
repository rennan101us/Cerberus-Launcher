import { app, dialog, Menu } from "electron";
import { UpdateManager } from "./update-manager";
import { WindowManager } from "./window-manager";
import { buildMacApplicationMenuTemplate } from "./application-menu-template";

export {
  buildMacApplicationMenuTemplate,
  type MacApplicationMenuDeps,
} from "./application-menu-template";

export const setupApplicationMenu = (): void => {
  if (process.platform !== "darwin") return;

  const appName = "Cerberus";
  const version = app.getVersion();

  app.setName(appName);
  app.setAboutPanelOptions({
    applicationName: appName,
    applicationVersion: version,
    copyright: `Copyright © ${new Date().getFullYear()} ${appName}`,
  });

  const template = buildMacApplicationMenuTemplate({
    appName,
    onCheckForUpdates: async () => {
      const hasUpdate = await UpdateManager.checkForUpdates();
      const targetWindow = WindowManager.mainWindow ?? undefined;

      if (hasUpdate) {
        const messageOptions: Electron.MessageBoxOptions = {
          type: "info",
          title: `${appName} Updates`,
          message: "An update is available.",
          detail: `Current version: v${version}`,
          buttons: ["OK"],
        };
        if (targetWindow) {
          await dialog.showMessageBox(targetWindow, messageOptions);
        } else {
          await dialog.showMessageBox(messageOptions);
        }
        return;
      }

      const messageOptions: Electron.MessageBoxOptions = {
        type: "info",
        title: `${appName} Updates`,
        message: "You're up to date!",
        detail: `${appName} v${version} is currently the newest version available.`,
        buttons: ["OK"],
      };
      if (targetWindow) {
        await dialog.showMessageBox(targetWindow, messageOptions);
      } else {
        await dialog.showMessageBox(messageOptions);
      }
    },
    onOpenSettings: () => {
      if (!WindowManager.mainWindow) {
        void WindowManager.createMainWindow().then(() => {
          WindowManager.redirect("settings");
        });
        return;
      }

      if (WindowManager.mainWindow.isMinimized()) {
        WindowManager.mainWindow.restore();
      }
      WindowManager.mainWindow.show();
      WindowManager.mainWindow.focus();
      WindowManager.redirect("settings");
    },
  });

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
};
