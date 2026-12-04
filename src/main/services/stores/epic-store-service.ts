import fs from "node:fs";
import path from "node:path";
import type { StoreLibraryGame } from "@types";
import { gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { EPIC_STORE_SESSION_PARTITION, openEpicAuthWindow } from "@main/services/epic/auth-window";
import { WindowManager } from "@main/services/window-manager";
import { logger } from "@main/services/logger";
import { getLegendaryConfigDir, logoutLegendary, runLegendary } from "./legendary-cli";
import { EpicStoreServiceImplLayer2 } from "./epic-store-service-parts/epic-store-service-layer-2";
export * from "./epic-store-service-parts/epic-store-service-shared";

export class EpicStoreServiceImpl extends EpicStoreServiceImplLayer2 {
  public startLogin(): Promise<{ ok: boolean; error?: string }> {
    if (this.disconnecting) return Promise.resolve({ ok: false, error: "disconnecting" });
    return new Promise((resolve) => {
      if (this.activeAuthWindow) {
        this.activeAuthWindow.close();
        this.activeAuthWindow = null;
      }

      let settled = false;
      const settle = (result: { ok: boolean; error?: string }) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      this.activeAuthWindow = openEpicAuthWindow({
        onCode: async (code: string) => {
          try {
            const authRes = await runLegendary(["auth", "--code", code]);
            if (authRes.code !== 0) {
              settle({
                ok: false,
                error: authRes.stderr.trim() || "epic-auth-failed",
              });
              return { ok: false, error: "auth-failed" };
            }

            const user = this.readLegendaryUser();
            if (!user?.account_id) {
              settle({ ok: false, error: "epic-user-missing" });
              return { ok: false, error: "auth-failed" };
            }

            this.storage.addEpicAccount({
              accountId: user.account_id,
              displayName: user.displayName || user.account_id,
              lastSyncAt: null,
              syncedGamesCount: 0,
            });
            WindowManager.sendToAppWindows("on-store-accounts-updated");

            // Connect Epic social and import library asynchronously
            void import("../social/epic-social-service")
              .then(({ EpicSocialService }) => EpicSocialService.connect())
              .catch((err) =>
                logger.warn("[EpicStore] Social connect error", err)
              );

            void this.syncLibrary().catch((err) =>
              logger.warn("[EpicStore] Post-login library sync failed", err)
            );

            settle({ ok: true });
            return { ok: true };
          } catch (err) {
            settle({
              ok: false,
              error: err instanceof Error ? err.message : "epic-auth-failed",
            });
            return { ok: false, error: "auth-failed" };
          } finally {
            this.activeAuthWindow?.close();
            this.activeAuthWindow = null;
          }
        },
        onCancel: async () => {
          this.activeAuthWindow = null;
          settle({ ok: false, error: "cancelled" });
          return { ok: false, error: "auth-failed" as const };
        },
        onError: async (error) => {
          this.activeAuthWindow = null;
          settle({ ok: false, error });
          return { ok: false, error };
        },
      });
    });
  }

  public async disconnect(accountId?: string): Promise<void> {
    if (this.disconnecting) throw new Error("Epic Games logout is in progress");
    const activeId = this.readLegendaryUser()?.account_id;
    if (accountId && activeId !== accountId) {
      this.storage.removeEpicAccount(accountId);
    } else {
      this.disconnecting = true;
      this.authRequests.abort();
      this.activeAuthWindow?.close();
      this.activeAuthWindow = null;
      const clearBrowser = async () => {
        const { session } = await import("electron");
        const epicSession = session.fromPartition(EPIC_STORE_SESSION_PARTITION);
        await epicSession.clearStorageData();
        await epicSession.clearAuthCache();
      };
      try {
        const finish = async () => {
          await fs.promises.rm(path.join(getLegendaryConfigDir(), "user.json"), { force: true });
          const { EpicSocialService } = await import("../social/epic-social-service");
          await EpicSocialService.disconnect();
          if (accountId) this.storage.removeEpicAccount(accountId);
          else this.storage.setEpic(null);
        };
        if (activeId) await logoutLegendary(clearBrowser, finish);
        else {
          await clearBrowser();
          await finish();
        }
      } finally {
        this.authRequests = new AbortController();
        this.disconnecting = false;
      }
    }
    WindowManager.sendToAppWindows("on-store-accounts-updated");
  }

  public async getOwnedGames(): Promise<StoreLibraryGame[]> {
    const results: StoreLibraryGame[] = [];
    for await (const [, game] of gamesSublevel.iterator()) {
      if (game.isDeleted) continue;
      if (game.shop !== "epic" && !game.hasActiveEpicImport) continue;
      const assets = await gamesShopAssetsSublevel
        .get(levelKeys.game(game.shop, game.objectId))
        .catch(() => null);
      results.push({
        provider: "epic",
        storeId: game.objectId,
        title: game.title,
        coverUrl:
          assets?.coverImageUrl ||
          assets?.libraryImageUrl ||
          game.iconUrl ||
          null,
        installed: Boolean(
          game.executablePath && fs.existsSync(game.executablePath)
        ),
      });
    }
    return results;
  }
}

export const EpicStoreService = new EpicStoreServiceImpl();
