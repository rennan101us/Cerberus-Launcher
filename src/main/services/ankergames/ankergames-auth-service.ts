import { BrowserWindow, session } from "electron";
import { logger } from "@main/services/logger";

const ANKER_PARTITION = "persist:ankergames";
const ANKER_BASE_URL = "https://ankergames.net";
const ANKER_LOGIN_URL = "https://ankergames.net/login";
const REQUEST_TIMEOUT_MS = 12_000;

export interface AnkerAuthStatus {
  connected: boolean;
  hasCloudflareClearance: boolean;
}

class AnkerGamesAuthServiceImpl {
  private loginWindow: BrowserWindow | null = null;

  public getSession() {
    return session.fromPartition(ANKER_PARTITION);
  }

  public async getAuthStatus(): Promise<AnkerAuthStatus> {
    try {
      const cookies = await this.getSession().cookies.get({
        domain: "ankergames.net",
      });
      const hasCloudflareClearance = cookies.some(
        (c) => c.name === "cf_clearance"
      );
      const hasAuthCookie = cookies.some((c) =>
        /session|token|auth|remember|ankergames/i.test(c.name)
      );
      return {
        connected: hasAuthCookie || hasCloudflareClearance,
        hasCloudflareClearance,
      };
    } catch (err) {
      logger.warn("[AnkerGamesAuth] Failed to inspect session cookies", err);
      return { connected: false, hasCloudflareClearance: false };
    }
  }

  public async openLoginWindow(): Promise<AnkerAuthStatus> {
    if (this.loginWindow && !this.loginWindow.isDestroyed()) {
      this.loginWindow.focus();
      return this.getAuthStatus();
    }

    return new Promise<AnkerAuthStatus>((resolve) => {
      const win = new BrowserWindow({
        width: 560,
        height: 740,
        title: "Conectar Conta AnkerGames",
        autoHideMenuBar: true,
        webPreferences: {
          partition: ANKER_PARTITION,
          nodeIntegration: false,
          contextIsolation: true,
        },
      });

      this.loginWindow = win;
      let resolved = false;

      const finish = async () => {
        if (resolved) return;
        resolved = true;
        this.loginWindow = null;
        const status = await this.getAuthStatus();
        resolve(status);
      };

      win.on("closed", () => {
        void finish();
      });

      void win.loadURL(ANKER_LOGIN_URL);
    });
  }

  public async disconnect(): Promise<void> {
    try {
      await this.getSession().clearStorageData();
      logger.info("[AnkerGamesAuth] Cleared AnkerGames session data");
    } catch (err) {
      logger.warn("[AnkerGamesAuth] Failed to clear session", err);
    }
  }

  public async fetchWithSession(
    url: string
  ): Promise<{ ok: boolean; status: number; html: string; needsReauth: boolean }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await this.getSession().fetch(url, {
        headers: {
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          Referer: ANKER_BASE_URL,
        },
        signal: controller.signal,
      });

      const html = await response.text();
      const isChallenge =
        response.status === 403 ||
        html.includes("challenges.cloudflare.com") ||
        html.includes("_cf_chl_opt");

      return {
        ok: response.ok && !isChallenge,
        status: response.status,
        html,
        needsReauth: isChallenge,
      };
    } catch (err) {
      logger.warn(`[AnkerGamesAuth] fetchWithSession failed for ${url}:`, err);
      return { ok: false, status: 0, html: "", needsReauth: false };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const AnkerGamesAuthService = new AnkerGamesAuthServiceImpl();
