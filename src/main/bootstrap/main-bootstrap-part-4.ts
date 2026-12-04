import { app, BrowserWindow, dialog } from "electron";
import i18n from "i18next";
import { logger, clearGamesPlaytime, WindowManager, Lock, PowerSaveBlockerManager, DownloadOrchestrator, emulators } from "@main/services";
import { TorrentService } from "../services/torrent-service";
import { DownloadManager } from "../services/download/download-manager";
import { saveSocialWindowsSession } from "../services/social-windows-session";
import { achievementNotificationPresenter } from "../services/achievement-notification-presenter-electron";
import { shutdownEpicIntegration } from "../services/epic";
import { bootstrapState } from "./main-bootstrap-part-1";
import { saveRecompilationPlaytimeOnQuit } from "./main-bootstrap-part-3";
import { initializeApp } from "./main-bootstrap-part-2";

app.on("before-quit", async (e) => {
  if (!bootstrapState.canAppBeClosed) {
    e.preventDefault();
    if (bootstrapState.isAppClosing) return;
    bootstrapState.isAppClosing = true;
    await saveSocialWindowsSession();
    await import("../services/social/social-hub-service")
      .then(({ SocialHubService }) => SocialHubService.shutdown())
      .catch(() => {});
    try {
      await shutdownEpicIntegration();
    } catch {
      bootstrapState.isAppClosing = false;
      logger.error(
        "Epic operation shutdown is unconfirmed; application remains open"
      );
      dialog.showErrorBox(
        i18n.t("epic_games", { ns: "settings" }),
        i18n.t("epic_shutdown_failed", { ns: "settings" })
      );
      return;
    }
    DownloadOrchestrator.cancelPendingDebridPreparations();
    PowerSaveBlockerManager.reset();
    try {
      await DownloadManager.pauseDownload();
    } catch (error) {
      logger.error("Could not save active download before quitting", error);
    }
    const results = await Promise.allSettled([
      Lock.releaseLock(),
      TorrentService.shutdown(),
      clearGamesPlaytime(),
      saveRecompilationPlaytimeOnQuit(),
      emulators.stopAllEmulatorSouvenirCaptureSessions(),
      import("../services/cloud-streaming/embedded-cloud-player").then(
        ({ EmbeddedCloudPlayer }) => EmbeddedCloudPlayer.closeSession()
      ),
      import("../services/cloud-streaming/macos-awdl-guard").then(
        ({ MacOsAwdlGuard }) => MacOsAwdlGuard.forceRestore()
      ),
    ]);
    for (const result of results) {
      if (result.status === "rejected") {
        logger.error("Application shutdown cleanup failed", result.reason);
      }
    }
    achievementNotificationPresenter.shutdown();
    bootstrapState.canAppBeClosed = true;
    app.quit();
  }
});

app.on("will-quit", () => {
  logger.info("Application will quit");
});

app.on("activate", () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    WindowManager.createMainWindow();
    return;
  }
  const mainWindow = WindowManager.mainWindow;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    if (process.platform === "darwin") {
      app.focus({ steal: true });
    }
    mainWindow.show();
    mainWindow.focus();
  }
});

app.once("ready", initializeApp);
