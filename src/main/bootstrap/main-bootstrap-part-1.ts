import { initializeCerberusStorageRoot } from "../services/storage-root";
import { app, crashReporter, protocol } from "electron";
import updater from "electron-updater";
import i18n from "i18next";
import path from "node:path";
import { logger } from "@main/services";
import resources from "@locales";
import { CERBERUS_PROTOCOL } from "../helpers/cerberus-deep-link";
import { removeAppImageLibraryPath } from "../helpers/remove-appimage-library-path";

initializeCerberusStorageRoot();

process.on("uncaughtException", (error) => {
  logger.error("[Main] Uncaught exception:", error);
});

process.on("unhandledRejection", (reason) => {
  logger.error("[Main] Unhandled promise rejection:", reason);
});

if (process.platform === "linux") removeAppImageLibraryPath();

crashReporter.start({
  uploadToServer: false,
});

export const { autoUpdater } = updater;

autoUpdater.logger = logger;

export const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) app.quit();

if (process.platform === "linux") {
  app.commandLine.appendSwitch("ozone-platform-hint", "auto");
}

if (process.platform === "darwin") {
  app.commandLine.appendSwitch("disable-background-timer-throttling");
}

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

app.commandLine.appendSwitch("enable-media-stream");

app.commandLine.appendSwitch("ignore-gpu-blocklist");

app.commandLine.appendSwitch("enable-accelerated-video");

app.commandLine.appendSwitch("enable-gpu-rasterization");

app.commandLine.appendSwitch("enable-zero-copy");

i18n.init({
  resources,
  lng: "en",
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
});

export const pendingDeepLinks: string[] = [];

export const bootstrapState = { startupComplete: false, isAppClosing: false, canAppBeClosed: false };

protocol.registerSchemesAsPrivileged([
  {
    scheme: "local",
    privileges: { supportFetchAPI: true, corsEnabled: true, stream: true },
  },
  {
    scheme: "gradient",
    privileges: { supportFetchAPI: true, corsEnabled: true },
  },
]);

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(CERBERUS_PROTOCOL, process.execPath, [
      path.resolve(process.argv[1]),
    ]);
  }
} else {
  app.setAsDefaultProtocolClient(CERBERUS_PROTOCOL);
}
