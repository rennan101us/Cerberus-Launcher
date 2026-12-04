import { WindowManager } from "@main/services";
import { app, ipcMain } from "electron";
import { execFile } from "node:child_process";

ipcMain.handle("minimizeMainWindow", () => {
  WindowManager.minimizeMainWindow();
});

ipcMain.handle("toggleMaximizeMainWindow", () => {
  WindowManager.toggleMaximizeMainWindow();
});

ipcMain.handle("closeMainWindow", () => {
  WindowManager.closeMainWindow();
});

ipcMain.handle("isMainWindowMaximized", () =>
  WindowManager.isMainWindowMaximized()
);

ipcMain.handle("returnToLauncherFromGame", async () => {
  const mainWindow = WindowManager.mainWindow;
  if (!mainWindow || mainWindow.isDestroyed()) return;

  if (process.platform === "darwin" && !mainWindow.isFocused()) {
    await new Promise<void>((resolve) => {
      execFile(
        "/usr/bin/osascript",
        [
          "-e",
          'tell application "System Events" to set frontProc to first application process whose frontmost is true',
          "-e",
          'if name of frontProc is not "Cerberus" and name of frontProc is not "Electron" then set visible of frontProc to false',
        ],
        { timeout: 1500 },
        () => resolve()
      );
    });
    app.focus({ steal: true });
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
});
