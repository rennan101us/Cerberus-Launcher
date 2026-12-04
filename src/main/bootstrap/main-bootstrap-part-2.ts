import { app, net, powerMonitor, protocol, session } from "electron";
import i18n from "i18next";
import url from "node:url";
import { electronApp } from "@electron-toolkit/utils";
import { logger, WindowManager, DownloadOrchestrator, CrossOverProvisioner, CrossOverDiscovery, CrossOverCompatibilityService } from "@main/services";
import { db, levelKeys } from "../level";
import { UserPreferences } from "@types";
import { parseCerberusDeepLink } from "../helpers/cerberus-deep-link";
import { refreshPortableShortcutLauncher } from "../helpers/shortcut-launch";
import { loadState } from "../main";
import { loadSocialWindowsBounds } from "../services/social-windows-session";
import { initializeEpicIntegration, suspendEpicPlaytime, resumeEpicPlaytime } from "../services/epic";
import { setupApplicationMenu } from "../services/application-menu";
import { pendingDeepLinks, bootstrapState } from "./main-bootstrap-part-1";
import { isBackgroundDeepLink, COLD_START_BACKGROUND_DEEP_LINK_HOSTS, handleDeepLinkPath } from "./main-bootstrap-part-3";

export const initializeApp = async () => {
  refreshPortableShortcutLauncher();
  electronApp.setAppUserModelId("gg.cerberus.launcher");
  WindowManager.syncDynamicAppIcon();
  setupApplicationMenu();
  void import("../services/music/mini-player-controller")
    .then(({ startMiniPlayerController }) => startMiniPlayerController())
    .catch((error) => logger.warn("[MiniPlayerController]", error));

  logger.info("Crash dumps directory", app.getPath("crashDumps"));

  protocol.handle("local", (request) => {
    const rawPath = request.url.slice("local:".length);
    let decodedPath = rawPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      decodedPath = decodeURI(rawPath);
    }
    return net.fetch(url.pathToFileURL(decodedPath).toString());
  });

  protocol.handle("gradient", (request) => {
    const gradientCss = decodeURIComponent(
      request.url.slice("gradient:".length)
    );

    // Parse gradient CSS safely without regex to prevent ReDoS
    let direction = "45deg";
    let color1 = "#4a90e2";
    let color2 = "#7b68ee";

    // Simple string parsing approach - more secure than regex
    if (
      gradientCss.startsWith("linear-gradient(") &&
      gradientCss.endsWith(")")
    ) {
      const content = gradientCss.slice(16, -1); // Remove "linear-gradient(" and ")"
      const parts = content.split(",").map((part) => part.trim());

      if (parts.length >= 3) {
        direction = parts[0];
        color1 = parts[1];
        color2 = parts[2];
      }
    }

    let x1 = "0%",
      y1 = "0%",
      x2 = "100%",
      y2 = "100%";

    if (direction === "to right") {
      y2 = "0%";
    } else if (direction === "to bottom") {
      x2 = "0%";
    } else if (direction === "45deg") {
      y1 = "100%";
      y2 = "0%";
    } else if (direction === "225deg") {
      x1 = "100%";
      x2 = "0%";
    } else if (direction === "315deg") {
      x1 = "100%";
      y1 = "100%";
      x2 = "0%";
      y2 = "0%";
    }
    // Note: "135deg" case removed as it uses all default values

    const svgContent = `
      <svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
        <defs>
          <linearGradient id="grad" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">
            <stop offset="0%" style="stop-color:${color1};stop-opacity:1" />
            <stop offset="100%" style="stop-color:${color2};stop-opacity:1" />
          </linearGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#grad)" />
      </svg>
    `;

    return new Response(svgContent, {
      headers: { "Content-Type": "image/svg+xml" },
    });
  });

  await WindowManager.loadWindowDecorationsPreference();

  try {
    await loadState();
  } catch (error) {
    logger.error("Failed to load app state during startup", error);
  }

  try {
    const startupPrefs = await db
      .get<string, UserPreferences | null>(levelKeys.userPreferences, {
        valueEncoding: "json",
      })
      .catch(() => null);

    const enableDoh = startupPrefs?.enableDoh !== false;
    app.configureHostResolver({
      enableBuiltInResolver: true,
      secureDnsMode: enableDoh ? "automatic" : "off",
      secureDnsServers: [
        "https://cloudflare-dns.com/dns-query",
        "https://dns.google/dns-query",
      ],
    });

    const proxyUrl = startupPrefs?.networkProxyUrl?.trim();
    if (proxyUrl) {
      await session.defaultSession.setProxy({ proxyRules: proxyUrl });
    }
  } catch (error) {
    logger.warn("Failed to configure DoH / proxy during startup", error);
  }
  // Optional integration failures must not interrupt launcher startup.
  void initializeEpicIntegration().catch((error) => {
    logger.warn("Epic integration initialization unavailable", error);
  });
  void import("../services/social/social-hub-service")
    .then(({ SocialHubService }) => SocialHubService.initialize())
    .catch((error) => {
      logger.warn("[SocialHub] Startup initialization warning", error);
    });

  void import("../services/extensions")
    .then(({ ExtensionRegistry }) => ExtensionRegistry.initialize())
    .catch((error) => {
      logger.warn("[ExtensionRegistry] Startup initialization warning", error);
    });

  if (process.platform === "darwin") {
    await CrossOverProvisioner.migrateLegacyBottlesToHeadBottle().catch(
      (error) => {
        logger.warn("[RedWine] Startup bottle migration notice", error);
      }
    );

    CrossOverProvisioner.resetRW().catch((error) => {
      logger.warn("[RedWine] Startup sync notice", error);
    });

    CrossOverDiscovery.autoImportBottleGames().catch((error) => {
      logger.warn(
        "[CrossOverDiscovery] Startup discovery encountered an issue:",
        error
      );
    });

    CrossOverDiscovery.enrichLibraryArtwork().catch((error) => {
      logger.warn(
        "[CrossOverDiscovery] Startup artwork enrichment encountered an issue:",
        error
      );
    });

    // Periodic macOS CrossOver compatibility sync from MacGamingDB, AppleGamingWiki & CodeWeavers
    setTimeout(() => {
      CrossOverCompatibilityService.syncLibraryCompatibility().catch(
        (error) => {
          logger.warn(
            "[CrossOverCompatibility] Initial background sync notice:",
            error
          );
        }
      );
    }, 15_000);

    setInterval(
      () => {
        CrossOverCompatibilityService.syncLibraryCompatibility().catch(
          (error) => {
            logger.warn(
              "[CrossOverCompatibility] Periodic background sync notice:",
              error
            );
          }
        );
      },
      6 * 60 * 60 * 1000
    );
  }

  // Suspend can outlive the 60s stall watchdog; reconnect right away instead
  powerMonitor.on("suspend", suspendEpicPlaytime);
  powerMonitor.on("resume", () => {
    resumeEpicPlaytime();
    DownloadOrchestrator.onNetworkStatusChanged({
      online: true,
      switched: true,
    });
  });

  const language = await db
    .get<string, string>(levelKeys.language, {
      valueEncoding: "utf8",
    })
    .catch(() => "en");

  if (language) i18n.changeLanguage(language);

  // Check if starting from a "run" deep link - don't show main window in that case
  const deepLinkArg = process.argv.find((arg) => parseCerberusDeepLink(arg));

  await loadSocialWindowsBounds();
  const startupDeepLink = pendingDeepLinks.at(-1) ?? deepLinkArg;

  if (
    !process.argv.includes("--hidden") &&
    !isBackgroundDeepLink(startupDeepLink, COLD_START_BACKGROUND_DEEP_LINK_HOSTS)
  ) {
    WindowManager.createMainWindow();
  }

  WindowManager.createSystemTray(language || "en");

  bootstrapState.startupComplete = true;
  for (const link of new Set([...pendingDeepLinks, deepLinkArg])) {
    handleDeepLinkPath(link);
  }
  pendingDeepLinks.length = 0;
};
