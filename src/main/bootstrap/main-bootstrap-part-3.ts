import { app } from "electron";
import url from "node:url";
import { optimizer } from "@electron-toolkit/utils";
import { logger, WindowManager } from "@main/services";
import { db, gamesSublevel, levelKeys } from "../level";
import { GameShop, UserPreferences } from "@types";
import { launchGame, openClassicsGame } from "../helpers";
import { recompilationGameSessions } from "../services/game-running-state";
import { parseCerberusDeepLink } from "../helpers/cerberus-deep-link";
import { lookupCachedPlatform } from "../events/library/get-library";
import { closeSteamOpenIdWindow, notifySteamConnectError, notifySteamConnected } from "../services/steam-integration/steam-store-session";
import { completeSteamOpenIdConnection, parseSteamOpenIdReturn } from "../services/steam-integration/steam-openid-return";
import { steamSyncOrchestrator } from "../services/steam-integration/steam-sync-orchestrator";
import { pendingDeepLinks, bootstrapState } from "./main-bootstrap-part-1";

app.on("browser-window-created", (_, window) => {
  optimizer.watchWindowShortcuts(window);
});

app.on("child-process-gone", (_event, details) => {
  logger.error("Child process gone", {
    type: details.type,
    reason: details.reason,
    exitCode: details.exitCode,
    serviceName: details.serviceName,
    name: details.name,
  });
});

app.on("render-process-gone", (_event, _webContents, details) => {
  logger.error("Render process gone", {
    reason: details.reason,
    exitCode: details.exitCode,
  });
});

export const COLD_START_BACKGROUND_DEEP_LINK_HOSTS = new Set(["run"]);

export const RUNNING_BACKGROUND_DEEP_LINK_HOSTS = new Set(["run"]);

export const isBackgroundDeepLink = (
  uri: string | undefined,
  backgroundHosts: ReadonlySet<string>
) => {
  const link = parseCerberusDeepLink(uri);
  return link !== null && backgroundHosts.has(link.host);
};

export const handleRunGame = async (shop: GameShop, objectId: string) => {
  const gameKey = levelKeys.game(shop, objectId);
  const game = await gamesSublevel.get(gameKey);

  if (!game) {
    logger.error("Game not found", { shop, objectId });
    return;
  }

  const userPreferences = await db.get<string, UserPreferences | null>(
    levelKeys.userPreferences,
    { valueEncoding: "json" }
  );

  // Only open main window if setting is disabled
  if (!userPreferences?.hideToTrayOnGameStart) {
    WindowManager.createMainWindow();
  }

  if (shop === "launchbox") {
    if (!game.platform) {
      const cachedPlatform = await lookupCachedPlatform(gameKey);
      if (cachedPlatform) {
        game.platform = cachedPlatform;
        await gamesSublevel.put(gameKey, game).catch(() => {});
      }
    }
    await openClassicsGame(shop, objectId).catch((error) => {
      if (
        (error as { code?: string }).code !== "RECOMPILATION_ALREADY_RUNNING"
      ) {
        throw error;
      }
    });
    return;
  }

  if (!game.executablePath) {
    logger.error("Game has no executable path", { shop, objectId });
    return;
  }

  await launchGame({
    shop,
    objectId,
    executablePath: game.executablePath,
    launchOptions: game.launchOptions,
  });
};

export const handleDeepLinkPath = (uri?: string) => {
  const url = parseCerberusDeepLink(uri);
  if (!uri || !url) return;

  try {
    if (url.host === "run") {
      const shop = url.searchParams.get("shop") as GameShop | null;
      const objectId = url.searchParams.get("objectId");

      if (shop && objectId) {
        void handleRunGame(shop, objectId).catch((error) => {
          logger.error("Failed to launch game from deep link", error);
          WindowManager.createMainWindow();
        });
      }

      return;
    }

    if (url.host === "join") {
      const shop = (url.searchParams.get("shop") || "steam") as GameShop;
      const objectId =
        url.searchParams.get("id") || url.searchParams.get("objectId");

      if (shop && objectId) {
        void handleRunGame(shop, objectId).catch((error) => {
          logger.error("Failed to launch game from join deep link", error);
          WindowManager.createMainWindow();
        });
      }

      return;
    }

    if (url.host === "install-source") {
      WindowManager.redirect(`settings${url.search}`);
      return;
    }

    if (url.host === "profile") {
      const userId = url.searchParams.get("userId");

      if (userId) {
        WindowManager.redirect(`profile/${userId}`);
      }

      return;
    }

    if (url.host === "install-theme") {
      const themeName = url.searchParams.get("theme");
      const authorId = url.searchParams.get("authorId");
      const authorName = url.searchParams.get("authorName");

      if (themeName && authorId && authorName) {
        WindowManager.redirect(
          `settings?theme=${themeName}&authorId=${authorId}&authorName=${authorName}`
        );
      }

      return;
    }

    if (url.host === "steam-connected") {
      closeSteamOpenIdWindow();
      const result = parseSteamOpenIdReturn(uri);
      if (result?.kind === "error") {
        notifySteamConnectError(result.code);
        return;
      }
      completeSteamOpenIdConnection({
        clearReconnectRequired: () =>
          steamSyncOrchestrator.clearReconnectRequired(),
        notifyConnected: notifySteamConnected,
      });
    }
  } catch (error) {
    logger.error("Error handling deep link", uri, error);
  }
};

app.on("second-instance", (_event, commandLine) => {
  const deepLink = commandLine.find((arg) => parseCerberusDeepLink(arg));
  if (!bootstrapState.startupComplete) {
    if (deepLink) pendingDeepLinks.push(deepLink);
    return;
  }
  // Check if this is a "run" deep link - don't show main window in that case
  if (!isBackgroundDeepLink(deepLink, RUNNING_BACKGROUND_DEEP_LINK_HOSTS)) {
    if (WindowManager.mainWindow) {
      if (WindowManager.mainWindow.isMinimized())
        WindowManager.mainWindow.restore();

      WindowManager.mainWindow.focus();
    } else {
      WindowManager.createMainWindow();
    }
  }

  handleDeepLinkPath(deepLink);
});

app.on("open-url", (event, url) => {
  if (!parseCerberusDeepLink(url)) return;
  event.preventDefault();
  if (!bootstrapState.startupComplete) {
    pendingDeepLinks.push(url);
    return;
  }
  handleDeepLinkPath(url);
});

app.on("window-all-closed", () => {
  WindowManager.clearMainWindow();
});

export const saveRecompilationPlaytimeOnQuit = async () => {
  if (recompilationGameSessions.size === 0) return;
  const session = await import("../events/recompilation/recompilation-session");
  await session.saveRecompilationPlaytimeOnQuit();
};


