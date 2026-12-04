import { BrowserWindow, session } from "electron";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { AmazonLunaStoreServiceImplLayer1 } from "./amazon-luna-store-service-parts/amazon-luna-store-service-layer-1";
import { LUNA_PARTITION, MODERN_USER_AGENT, isRealAmazonAuthCookie, POPULAR_LUNA_TITLES } from "./amazon-luna-store-service-parts/amazon-luna-store-service-shared";
import {
  buildLunaProfileScript,
  isGenericCloudAccountName,
  sanitizeDetectedAccountName,
} from "./cloud-profile-extractor";
export * from "./amazon-luna-store-service-parts/amazon-luna-store-service-shared";

export class AmazonLunaStoreServiceImpl extends AmazonLunaStoreServiceImplLayer1 {
  public startLogin(): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      if (this.activeLoginWindow && !this.activeLoginWindow.isDestroyed()) {
        this.activeLoginWindow.focus();
        resolve({ ok: true });
        return;
      }

      const customSession = session.fromPartition(LUNA_PARTITION);
      const authWindow = new BrowserWindow({
        width: 1024,
        height: 768,
        title: "Amazon Luna - Login",
        webPreferences: {
          session: customSession,
          sandbox: true,
          nodeIntegration: false,
          contextIsolation: true,
        },
      });

      this.activeLoginWindow = authWindow;
      authWindow.webContents.setUserAgent(MODERN_USER_AGENT);

      let detectedAvatar: string | null = null;
      let detectedName: string | null = null;
      let accountSaved = false;
      let savedAccountName: string | null = null;

      const getAllAmazonCookies = async (sess: Electron.Session) => {
        const all = await sess.cookies.get({}).catch(() => []);
        return all.filter((c) => {
          const d = (c.domain || "").toLowerCase();
          return d.includes("amazon.") || d.includes("luna.amazon");
        });
      };

      const checkAndPersistLogin = async (fromClose: boolean) => {
        const allCookies = await getAllAmazonCookies(customSession);
        const hasAuth = allCookies.some((c) => isRealAmazonAuthCookie(c.name));
        if (!hasAuth) return false;

        await customSession.cookies.flushStore();

        const cleanDetected = sanitizeDetectedAccountName(detectedName);
        const existing = this.storage.getLuna();
        const accountName: string =
          cleanDetected ||
          (existing && !isGenericCloudAccountName("luna", existing.accountName)
            ? existing.accountName
            : "Amazon Luna Gamer");
        const avatarUrl =
          detectedAvatar ||
          existing?.avatarUrl ||
          `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(accountName)}&backgroundColor=4f46e5`;

        if (
          savedAccountName &&
          isGenericCloudAccountName("luna", savedAccountName) &&
          !isGenericCloudAccountName("luna", accountName)
        ) {
          this.storage.renameLunaAccount(savedAccountName, accountName);
        } else if (
          existing &&
          isGenericCloudAccountName("luna", existing.accountName) &&
          !isGenericCloudAccountName("luna", accountName)
        ) {
          this.storage.renameLunaAccount(existing.accountName, accountName);
        }

        this.storage.addLunaAccount({
          accountName,
          avatarUrl,
          lastSyncAt: existing?.lastSyncAt ?? null,
          syncedGamesCount: existing?.syncedGamesCount ?? 0,
          partition: LUNA_PARTITION,
        });
        accountSaved = true;
        savedAccountName = accountName;
        WindowManager.sendToAppWindows("on-store-accounts-updated");
        if (fromClose) {
          void this.syncLibrary().catch((e) =>
            logger.warn("[AmazonLuna] Post-login sync failed", e)
          );
        }
        return true;
      };

      authWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) {
          void authWindow.loadURL(url).catch(() => {});
        }
        return { action: "deny" };
      });

      const extractProfile = async () => {
        if (!authWindow || authWindow.isDestroyed()) return;
        try {
          const res = await authWindow.webContents.executeJavaScript(
            buildLunaProfileScript()
          );
          if (res?.avatar) detectedAvatar = res.avatar;
          const cleanName = sanitizeDetectedAccountName(res?.name);
          if (cleanName) detectedName = cleanName;
          const shouldUpgradeGeneric =
            accountSaved &&
            isGenericCloudAccountName("luna", savedAccountName) &&
            Boolean(cleanName);
          if (!accountSaved || shouldUpgradeGeneric) {
            const firstSave = !accountSaved;
            const saved = await checkAndPersistLogin(false);
            if (saved && firstSave) {
              void this.syncLibrary().catch((e) =>
                logger.warn("[AmazonLuna] Live post-login sync failed", e)
              );
            }
          }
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

      authWindow.loadURL("https://luna.amazon.com").catch((err) => {
        logger.error("[AmazonLuna] Error loading Luna page", err);
      });

      authWindow.on("closed", async () => {
        clearInterval(pollTimer);
        this.activeLoginWindow = null;
        try {
          const saved = await checkAndPersistLogin(true);
          if (saved || accountSaved) {
            resolve({ ok: true });
          } else {
            resolve({ ok: false, error: "login-incomplete" });
          }
        } catch (error) {
          logger.error("[AmazonLuna] Failed checking cookies", error);
          resolve({ ok: false, error: String(error) });
        }
      });
    });
  }

  public async syncAuthFromSession(
    sess: Electron.Session,
    partition: string = LUNA_PARTITION
  ): Promise<boolean> {
    try {
      const allSessCookies = await sess.cookies.get({}).catch(() => []);
      const allCookies = allSessCookies.filter((c) => {
        const d = (c.domain || "").toLowerCase();
        return d.includes("amazon.") || d.includes("luna.amazon");
      });
      const hasAuth = allCookies.some((c) => isRealAmazonAuthCookie(c.name));
      if (!hasAuth) return false;

      await sess.cookies.flushStore();
      const current = this.storage.getLuna();
      if (
        !current ||
        current.accountName === "Amazon Prime Gaming" ||
        current.accountName === "Amazon Luna"
      ) {
        this.storage.addLunaAccount({
          accountName: "Amazon Luna Gamer",
          avatarUrl: `https://api.dicebear.com/7.x/identicon/svg?seed=Luna&backgroundColor=4f46e5`,
          lastSyncAt: new Date().toISOString(),
          syncedGamesCount: POPULAR_LUNA_TITLES.length,
          partition,
        });
        WindowManager.sendToAppWindows("on-store-accounts-updated");
      }
      return true;
    } catch {
      return false;
    }
  }

  public renameAccount(currentName: string, newName: string): boolean {
    const ok = this.storage.renameLunaAccount(currentName, newName);
    if (ok) WindowManager.sendToAppWindows("on-store-accounts-updated");
    return ok;
  }

  public disconnect(accountName?: string): void {
    if (accountName) {
      this.storage.removeLunaAccount(accountName);
    } else {
      this.storage.setLuna(null);
    }
    const customSession = session.fromPartition(LUNA_PARTITION);
    void customSession.clearStorageData();
    WindowManager.sendToAppWindows("on-store-accounts-updated");
  }
}

export const AmazonLunaStoreService = new AmazonLunaStoreServiceImpl();
