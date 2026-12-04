import { BrowserWindow, session } from "electron";
import { steamSyncLogger } from "../../logger";
import { parseSteamCommunityPageSteamId, parseSteamStoreSessionConfig, resolveSteamCommunityLogin, type SteamCommunityLogin, type SteamWebApiToken } from "../steam-store-session-config";
import { parseSteamTimezoneOffsetSeconds } from "../steam-community-achievements";
import { isSteamSyncAbortError } from "../steam-sync-errors";
import { applySteamSessionUserAgent, STEAM_SESSION_PARTITION, STEAM_COMMUNITY_REFRESH_URL, createSteamCommunityCookieFetch, STEAM_STORE_EXPLORE_URL } from "./steam-store-session-part-1";

export type SteamCommunitySession = {
  fetch: typeof fetch;
  login: SteamCommunityLogin;
  timeZoneOffsetSeconds: number;
};

export const loadHiddenSteamPage = async <T>(
  url: string,
  signal: AbortSignal | undefined,
  read: (window: BrowserWindow) => Promise<T>
): Promise<T> => {
  applySteamSessionUserAgent();

  const window = new BrowserWindow({
    show: false,
    width: 800,
    height: 600,
    webPreferences: {
      partition: STEAM_SESSION_PARTITION,
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  const abort = () => {
    if (!window.isDestroyed()) {
      window.destroy();
    }
  };

  const abortError = () => {
    const error = new Error("steam-sync-aborted");
    error.name = "AbortError";
    return error;
  };

  signal?.addEventListener("abort", abort, { once: true });

  try {
    if (signal?.aborted) {
      throw abortError();
    }

    await window.loadURL(url);
    return await read(window);
  } catch (error) {
    // Destroying the window on abort rejects the load with ERR_ABORTED.
    if (signal?.aborted) {
      throw abortError();
    }
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
    if (!window.isDestroyed()) {
      window.destroy();
    }
  }
};

export const refreshSteamCommunityLogin = (signal?: AbortSignal) =>
  loadHiddenSteamPage(STEAM_COMMUNITY_REFRESH_URL, signal, async (window) => {
    const currentUrl = window.webContents.getURL();
    const steamIdRaw: unknown = await window.webContents.executeJavaScript(
      'typeof g_steamID === "undefined" ? null : g_steamID'
    );

    const steamId64 = parseSteamCommunityPageSteamId({
      currentUrl,
      steamIdRaw,
    });
    if (!steamId64) {
      steamSyncLogger.log("Steam Community session is logged out", currentUrl);
    }

    return steamId64;
  });

export const readSteamCommunitySession = async (
  signal?: AbortSignal
): Promise<SteamCommunitySession> => {
  let refreshed: { steamId64: string | null } | null = null;
  try {
    refreshed = { steamId64: await refreshSteamCommunityLogin(signal) };
  } catch (error) {
    if (isSteamSyncAbortError(error)) throw error;
    steamSyncLogger.error(
      "Steam Community refresh failed, using stored cookies",
      error
    );
  }

  const steamSession = session.fromPartition(STEAM_SESSION_PARTITION);
  const [communityCookies, storeCookies] = await Promise.all([
    steamSession.cookies.get({ url: "https://steamcommunity.com/" }),
    steamSession.cookies.get({ url: "https://store.steampowered.com/" }),
  ]);
  const hasLoginCookie = communityCookies.some(
    (cookie) => cookie.name === "steamLoginSecure" && cookie.value.length > 0
  );
  const login = resolveSteamCommunityLogin({ refreshed, hasLoginCookie });
  const timezone =
    communityCookies.find((cookie) => cookie.name === "timezoneOffset") ??
    storeCookies.find((cookie) => cookie.name === "timezoneOffset");
  const cookieHeader = communityCookies
    .filter((cookie) => cookie.value.length > 0)
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");

  return {
    fetch: createSteamCommunityCookieFetch(cookieHeader),
    login,
    timeZoneOffsetSeconds: parseSteamTimezoneOffsetSeconds(timezone?.value),
  };
};

export const getSteamWebApiToken = (
  signal?: AbortSignal
): Promise<SteamWebApiToken> =>
  loadHiddenSteamPage(STEAM_STORE_EXPLORE_URL, signal, async (window) => {
    const currentUrl = window.webContents.getURL();
    const config = (await window.webContents.executeJavaScript(`
      (() => {
        const el = document.getElementById("application_config");
        if (!el) {
          return { userInfoRaw: null, storeConfigRaw: null };
        }
        return {
          userInfoRaw: el.getAttribute("data-userinfo"),
          storeConfigRaw: el.getAttribute("data-store_user_config"),
        };
      })()
    `)) as { userInfoRaw: string | null; storeConfigRaw: string | null };

    return parseSteamStoreSessionConfig({
      ...config,
      currentUrl,
    });
  });
