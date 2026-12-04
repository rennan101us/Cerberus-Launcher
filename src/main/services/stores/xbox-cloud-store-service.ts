import { BrowserWindow, session } from "electron";
import { randomUUID } from "node:crypto";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { XboxCloudStoreServiceImplLayer1 } from "./xbox-cloud-store-service-parts/xbox-cloud-store-service-layer-1";
import { XBOX_PARTITION } from "./xbox-cloud-store-service-parts/xbox-cloud-store-service-shared";
import {
  buildXboxProfileScript,
  sanitizeDetectedAccountName,
} from "./cloud-profile-extractor";
export * from "./xbox-cloud-store-service-parts/xbox-cloud-store-service-shared";

export class XboxCloudStoreServiceImpl extends XboxCloudStoreServiceImplLayer1 {
  public startLogin(): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      if (this.activeLoginWindow && !this.activeLoginWindow.isDestroyed()) {
        this.activeLoginWindow.focus();
        resolve({ ok: true });
        return;
      }

      // Generate a dedicated, isolated partition so adding another account doesn't re-use the previous session's cookies
      const loginPartition = `persist:xbox_account_${randomUUID()}`;
      const customSession = session.fromPartition(loginPartition);
      const authWindow = new BrowserWindow({
        width: 1024,
        height: 768,
        title: "Xbox Cloud Gaming - Login",
        webPreferences: {
          session: customSession,
          sandbox: true,
          nodeIntegration: false,
          contextIsolation: true,
        },
      });

      this.activeLoginWindow = authWindow;

      let detectedAvatar: string | null = null;
      let detectedGamertag: string | null = null;

      const extractProfile = async () => {
        if (!authWindow || authWindow.isDestroyed()) return;
        try {
          const res = await authWindow.webContents.executeJavaScript(
            buildXboxProfileScript()
          );
          if (res?.avatar) detectedAvatar = res.avatar;
          const cleanGt = sanitizeDetectedAccountName(res?.gamertag);
          if (cleanGt) detectedGamertag = cleanGt;
        } catch {
          // ignore
        }
      };

      const pollTimer = setInterval(() => {
        void extractProfile();
      }, 1500);

      authWindow.webContents.on("did-finish-load", () => {
        void extractProfile();
      });

      authWindow.webContents.on("did-navigate-in-page", () => {
        void extractProfile();
      });

      authWindow.loadURL("https://www.xbox.com/play").catch((err) => {
        logger.error("[XboxCloud] Error loading Xbox login page", err);
      });

      authWindow.on("closed", async () => {
        clearInterval(pollTimer);
        this.activeLoginWindow = null;
        try {
          const cookies = await customSession.cookies.get({
            domain: "xbox.com",
          });
          const hasAuth = cookies.some((c) =>
            c.name.toLowerCase().includes("auth") || c.name.toLowerCase().includes("token")
          );

          const gamertag =
            detectedGamertag || (hasAuth ? "Xbox User" : "");

          if (gamertag) {
            const avatarUrl =
              detectedAvatar ||
              `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(gamertag)}&backgroundColor=107c10`;

            const existing = this.storage.getXboxAccounts().find(
              (a) => a.gamertag.toLowerCase() === gamertag.toLowerCase()
            );
            if (existing?.partition && existing.partition !== loginPartition) {
              void session.fromPartition(existing.partition).clearStorageData();
            }

            this.storage.addXboxAccount({
              gamertag,
              avatarUrl,
              lastSyncAt: null,
              syncedGamesCount: 0,
              partition: loginPartition,
            });
            WindowManager.sendToAppWindows("on-store-accounts-updated");
            void this.syncLibrary().catch((e) =>
              logger.warn("[XboxCloud] Post-login sync failed", e)
            );
            resolve({ ok: true });
          } else {
            void customSession.clearStorageData();
            resolve({ ok: false, error: "login-incomplete" });
          }
        } catch (error) {
          logger.error("[XboxCloud] Failed reading session cookies", error);
          void customSession.clearStorageData();
          resolve({ ok: false, error: String(error) });
        }
      });
    });
  }

  public disconnect(gamertag?: string): void {
    if (gamertag) {
      const target = this.storage.getXboxAccounts().find(
        (a) => a.gamertag.toLowerCase() === gamertag.toLowerCase()
      );
      if (target?.partition) {
        void session.fromPartition(target.partition).clearStorageData();
      }
      this.storage.removeXboxAccount(gamertag);
    } else {
      for (const acc of this.storage.getXboxAccounts()) {
        if (acc.partition) {
          void session.fromPartition(acc.partition).clearStorageData();
        }
      }
      void session.fromPartition(XBOX_PARTITION).clearStorageData();
      this.storage.setXbox(null);
    }
    WindowManager.sendToAppWindows("on-store-accounts-updated");
  }

  public setPrimaryAccount(gamertag: string): void {
    this.storage.setPrimaryXboxAccount(gamertag);
    WindowManager.sendToAppWindows("on-store-accounts-updated");
  }

  public renameAccount(currentGamertag: string, newGamertag: string): boolean {
    const ok = this.storage.renameXboxAccount(currentGamertag, newGamertag);
    if (ok) WindowManager.sendToAppWindows("on-store-accounts-updated");
    return ok;
  }
}

export const XboxCloudStoreService = new XboxCloudStoreServiceImpl();
