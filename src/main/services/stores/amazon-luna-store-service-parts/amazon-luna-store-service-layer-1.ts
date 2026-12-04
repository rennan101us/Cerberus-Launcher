import { BrowserWindow } from "electron";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { StoreAccountStorage } from "../store-account-storage";
import type { Game, ShopAssets, StoreAccount } from "@types";
import { POPULAR_LUNA_TITLES } from "./amazon-luna-store-service-shared";

export class AmazonLunaStoreServiceImplLayer1 {
  protected readonly storage = new StoreAccountStorage();

  protected syncing = false;

  protected activeLoginWindow: BrowserWindow | null = null;

  public getAccounts(): StoreAccount[] {
    const rawList = this.storage.getLunaAccounts();
    const storedList = rawList.filter((a) => Boolean(a.accountName?.trim()));
    if (!storedList.length) {
      return [{ provider: "luna", connected: false }];
    }
    return storedList.map((stored) => ({
      provider: "luna",
      connected: true,
      accountId: stored.accountName,
      accountName: stored.accountName,
      displayName: stored.accountName,
      avatarUrl:
        stored.avatarUrl ||
        `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(stored.accountName)}&backgroundColor=4f46e5`,
      lastSyncAt: stored.lastSyncAt,
      syncedGamesCount: stored.syncedGamesCount,
    }));
  }

  public getAccount(): StoreAccount {
    const list = this.getAccounts();
    return list[0] ?? { provider: "luna", connected: false };
  }

  public async syncLibrary(): Promise<{ syncedGamesCount: number }> {
    if (this.syncing) {
      return { syncedGamesCount: this.getAccount().syncedGamesCount ?? 0 };
    }

    this.syncing = true;
    try {
      logger.info("[AmazonLuna] Syncing Luna cloud gaming library...");
      let count = 0;

      for (const item of POPULAR_LUNA_TITLES) {
        const gameKey = levelKeys.game("luna", item.id);
        const existingGame = await gamesSublevel.get(gameKey).catch(() => null);

        const assetsPayload: ShopAssets & { updatedAt: number } = {
          updatedAt: Date.now(),
          objectId: item.id,
          shop: "luna",
          title: item.title,
          iconUrl: item.cover,
          libraryHeroImageUrl: item.hero,
          libraryImageUrl: item.cover,
          coverImageUrl: item.cover,
          logoImageUrl: item.logo || "",
          logoPosition: null,
          downloadSources: [],
        };
        await gamesShopAssetsSublevel.put(gameKey, assetsPayload);

        const gameRecord: Game = {
          ...(existingGame ?? {}),
          title: item.title,
          objectId: item.id,
          shop: "luna",
          remoteId: existingGame?.remoteId ?? null,
          source: "luna",
          isDeleted: false,
          iconUrl: assetsPayload.iconUrl,
          libraryHeroImageUrl: assetsPayload.libraryHeroImageUrl,
          logoImageUrl: assetsPayload.logoImageUrl,
          playTimeInMilliseconds: existingGame?.playTimeInMilliseconds ?? 0,
          lastTimePlayed: existingGame?.lastTimePlayed ?? null,
          addedToLibraryAt: existingGame?.addedToLibraryAt ?? new Date(),
          executablePath: null,
          launchOptions: null,
          favorite: existingGame?.favorite ?? false,
          automaticCloudSync: false,
          hasManuallyUpdatedPlaytime: existingGame?.hasManuallyUpdatedPlaytime ?? false,
        };

        await gamesSublevel.put(gameKey, gameRecord);
        count++;
      }

      const allAccounts = this.storage.getLunaAccounts();
      const now = new Date().toISOString();
      if (allAccounts.length > 0) {
        for (const acc of allAccounts) {
          this.storage.addLunaAccount({
            ...acc,
            lastSyncAt: now,
            syncedGamesCount: count,
          });
        }
      }

      WindowManager.sendToAppWindows("on-library-batch-complete");
      WindowManager.sendToAppWindows("on-store-accounts-updated");
      logger.info(`[AmazonLuna] Successfully synced ${count} games.`);
      return { syncedGamesCount: count };
    } finally {
      this.syncing = false;
    }
  }
}
