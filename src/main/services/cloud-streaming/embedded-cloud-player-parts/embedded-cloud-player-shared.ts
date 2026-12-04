import { logger } from "@main/services/logger";
import { StoreAccountStorage } from "@main/services/stores/store-account-storage";
import type { GameShop } from "@types";

export const GEFORCE_NOW_PARTITION = "persist:geforce_now";

export const GEFORCE_NOW_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

export const CHROME_134_SEC_CH_UA =
  '"Chromium";v="134", "Not:A-Brand";v="24", "Google Chrome";v="134"';

export interface EmbeddedBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OpenEmbeddedSessionOptions {
  mode: "game" | "login";
  shop: GameShop;
  url: string;
  title: string;
  partition: string;
  gameKey?: string;
  objectId?: string;
  onAuthCheck?: (sess: Electron.Session, webContents: Electron.WebContents) => Promise<boolean>;
  onClosed?: () => void;
}

export const configuredPartitions = new WeakSet<Electron.Session>();

export function configureGeForceNowSession(
  targetSession: Electron.Session,
  storage: StoreAccountStorage
): void {
  if (configuredPartitions.has(targetSession)) return;
  configuredPartitions.add(targetSession);

  try {
    targetSession.setUserAgent(GEFORCE_NOW_USER_AGENT);

    targetSession.webRequest.onBeforeSendHeaders(
      {
        urls: [
          "*://*.nvidiagrid.net/*",
          "*://*.nvidia.com/*",
          "*://accounts.google.com/*",
          "*://*.google.com/*",
          "*://login.live.com/*",
          "*://login.microsoftonline.com/*",
        ],
      },
      (details, callback) => {
        const headers = { ...details.requestHeaders };
        const url = details.url.toLowerCase();

        // Align User-Agent & sec-ch-ua on NVIDIA / Google / Microsoft auth endpoints so
        // HTTP headers match the real Chromium JS environment without BotGuard mismatch.
        headers["User-Agent"] = GEFORCE_NOW_USER_AGENT;
        headers["sec-ch-ua"] = CHROME_134_SEC_CH_UA;
        headers["sec-ch-ua-mobile"] = "?0";
        headers["sec-ch-ua-platform"] = '"macOS"';

        if (url.includes("nvidiagrid.net/v2/")) {
          const settings = storage.getGeForceNowSettings();
          if (settings.unlockHighFpsResolution) {
            headers["nv-device-os"] = "WINDOWS";
            headers["sec-ch-ua-platform"] = '"WINDOWS"';
            headers["sec-ch-ua-platform-version"] = "14.0.0";
          }
        }

        callback({ requestHeaders: headers });
      }
    );
  } catch (err) {
    logger.warn("[EmbeddedCloudPlayer] Failed configuring GFN headers", err);
  }
}
