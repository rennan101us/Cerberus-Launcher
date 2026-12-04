import { session } from "electron";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { EmbeddedCloudPlayer, GEFORCE_NOW_PARTITION } from "@main/services/cloud-streaming/embedded-cloud-player";
import { GFN_PLAY_URL, isRealNvidiaAuthCookie } from "./geforce-now-helpers";
import {
  buildGeForceNowProfileScript,
  isGenericCloudAccountName,
  sanitizeDetectedAccountName,
} from "./cloud-profile-extractor";
import { GeForceNowStoreServiceImplLayer1 } from "./geforce-now-store-service-parts/geforce-now-store-service-layer-1";
export * from "./geforce-now-store-service-parts/geforce-now-store-service-shared";

export class GeForceNowStoreServiceImpl extends GeForceNowStoreServiceImplLayer1 {
  public async startLogin(): Promise<{ ok: boolean; error?: string }> {
    let accountSaved = false;
    let savedAccountName: string | null = null;

    const persistDetectedAccount = async (
      sess: Electron.Session,
      webContents?: Electron.WebContents
    ): Promise<boolean> => {
      const allCookies = await sess.cookies.get({}).catch(() => []);
      const hasCookieAuth = allCookies.some((c) =>
        isRealNvidiaAuthCookie(c.name, c.domain)
      );

      let profile: { name?: string | null; avatar?: string | null; hasToken?: boolean } | null =
        null;

      if (webContents && !webContents.isDestroyed()) {
        profile = await webContents
          .executeJavaScript(buildGeForceNowProfileScript())
          .catch(() => null);
      }

      if (!hasCookieAuth && !profile?.hasToken) {
        return false;
      }

      await sess.cookies.flushStore().catch(() => {});

      const detectedName = sanitizeDetectedAccountName(profile?.name);
      const existing = this.storage.getGeForceNow();
      const cleanName =
        detectedName ||
        (existing && !isGenericCloudAccountName("geforce_now", existing.accountName)
          ? existing.accountName
          : "NVIDIA GeForce NOW");

      if (
        savedAccountName &&
        isGenericCloudAccountName("geforce_now", savedAccountName) &&
        !isGenericCloudAccountName("geforce_now", cleanName)
      ) {
        this.storage.renameGeForceNowAccount(savedAccountName, cleanName);
      } else if (
        existing &&
        isGenericCloudAccountName("geforce_now", existing.accountName) &&
        !isGenericCloudAccountName("geforce_now", cleanName)
      ) {
        this.storage.renameGeForceNowAccount(existing.accountName, cleanName);
      }

      this.storage.addGeForceNowAccount({
        accountName: cleanName,
        avatarUrl:
          profile?.avatar ||
          existing?.avatarUrl ||
          `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(cleanName)}&backgroundColor=76b900`,
        lastSyncAt: existing?.lastSyncAt ?? null,
        syncedGamesCount: existing?.syncedGamesCount ?? 0,
        partition: GEFORCE_NOW_PARTITION,
      });

      const firstSave = !accountSaved;
      accountSaved = true;
      savedAccountName = cleanName;
      WindowManager.sendToAppWindows("on-store-accounts-updated");

      if (firstSave) {
        void this.syncLibrary().catch((err) =>
          logger.warn("[GeForceNOW] Post-login library sync failed", err)
        );
      }
      return true;
    };

    try {
      await EmbeddedCloudPlayer.openSession({
        mode: "login",
        shop: "geforce_now",
        url: GFN_PLAY_URL,
        title: "NVIDIA GeForce NOW — Conectar Conta",
        partition: GEFORCE_NOW_PARTITION,
        onAuthCheck: async (sess, wc) => persistDetectedAccount(sess, wc),
        onClosed: () => {
          const customSession = session.fromPartition(GEFORCE_NOW_PARTITION);
          void persistDetectedAccount(customSession);
        },
      });
      return { ok: true };
    } catch (err) {
      logger.error("[GeForceNOW] Failed opening embedded login", err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public renameAccount(currentName: string, newName: string): boolean {
    const ok = this.storage.renameGeForceNowAccount(currentName, newName);
    if (ok) WindowManager.sendToAppWindows("on-store-accounts-updated");
    return ok;
  }

  public disconnect(accountName?: string): void {
    if (accountName) {
      this.storage.removeGeForceNowAccount(accountName);
    } else {
      this.storage.setGeForceNow(null);
    }
    const customSession = session.fromPartition(GEFORCE_NOW_PARTITION);
    void customSession.clearStorageData();
    WindowManager.sendToAppWindows("on-store-accounts-updated");
  }
}

export const GeForceNowStoreService = new GeForceNowStoreServiceImpl();
