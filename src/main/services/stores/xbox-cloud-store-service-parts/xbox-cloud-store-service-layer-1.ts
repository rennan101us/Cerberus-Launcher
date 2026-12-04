import { BrowserWindow } from "electron";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { StoreAccountStorage } from "../store-account-storage";
import type { Game, ShopAssets, StoreAccount } from "@types";
import { XBOX_CLOUD_SIGL_URL, XBOX_DISPLAY_CATALOG_URL, XBOX_PARTITION } from "./xbox-cloud-store-service-shared";
import type { SiglItem, DisplayCatalogProduct } from "./xbox-cloud-store-service-shared";

export class XboxCloudStoreServiceImplLayer1 {
  protected readonly storage = new StoreAccountStorage();

  protected syncing = false;

  protected activeLoginWindow: BrowserWindow | null = null;

  public getAccounts(): StoreAccount[] {
    const storedList = this.storage.getXboxAccounts();
    if (!storedList.length) {
      return [{ provider: "xbox", connected: false }];
    }
    return storedList.map((stored, index) => ({
      provider: "xbox",
      connected: true,
      accountId: stored.gamertag,
      accountName: stored.gamertag,
      displayName: stored.gamertag,
      avatarUrl:
        stored.avatarUrl ||
        `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(stored.gamertag)}&backgroundColor=107c10`,
      lastSyncAt: stored.lastSyncAt,
      syncedGamesCount: stored.syncedGamesCount,
      isPrimary: index === 0,
      partition: stored.partition || XBOX_PARTITION,
    }));
  }

  public getAccount(): StoreAccount {
    const list = this.getAccounts();
    return list[0] ?? { provider: "xbox", connected: false };
  }

  public async syncLibrary(): Promise<{ syncedGamesCount: number }> {
    if (this.syncing) {
      return { syncedGamesCount: this.getAccount().syncedGamesCount ?? 0 };
    }

    this.syncing = true;
    try {
      logger.info("[XboxCloud] Fetching Cloud Gaming catalog from Microsoft SIGL API...");
      const siglRes = await fetch(XBOX_CLOUD_SIGL_URL, {
        headers: { "User-Agent": "CerberusLauncher/1.0" },
      });

      if (!siglRes.ok) {
        throw new Error(`Failed to fetch Xbox SIGL list (HTTP ${siglRes.status})`);
      }

      const siglData = (await siglRes.json()) as SiglItem[];
      const productIds = siglData
        .map((item) => item.id?.trim())
        .filter((id): id is string => Boolean(id && id.length > 5));

      logger.info(`[XboxCloud] Discovered ${productIds.length} titles in Xbox Cloud catalog.`);

      let count = 0;
      const batchSize = 20;

      for (let i = 0; i < productIds.length; i += batchSize) {
        const batchIds = productIds.slice(i, i + batchSize);
        const url = `${XBOX_DISPLAY_CATALOG_URL}?bigIds=${batchIds.join(",")}&market=US&languages=en-us`;

        try {
          const catRes = await fetch(url, {
            headers: { "User-Agent": "CerberusLauncher/1.0" },
          });
          if (!catRes.ok) continue;

          const catData = (await catRes.json()) as { Products?: DisplayCatalogProduct[] };
          const products = catData.Products || [];

          for (const prod of products) {
            if (!prod.ProductId) continue;
            const props = prod.LocalizedProperties?.[0];
            const title = props?.ProductTitle?.trim() || `Xbox Cloud Game ${prod.ProductId}`;
            const images = props?.Images || [];

            const posterImg = images.find((img) =>
              img.ImagePurpose === "BoxArt" || img.ImagePurpose === "Poster"
            )?.Uri || images.find((img) => img.ImagePurpose === "Tile")?.Uri;
            const heroImg = images.find((img) =>
              img.ImagePurpose === "SuperHeroArt" ||
              img.ImagePurpose === "TitledHeroArt" ||
              img.ImagePurpose === "FeaturePromotionalArt"
            )?.Uri || images.find((img) => img.ImagePurpose === "Screenshot")?.Uri;
            const logoImg = images.find((img) => img.ImagePurpose === "Logo")?.Uri;
            const iconImg = images.find((img) =>
              img.ImagePurpose === "Logo" || img.ImagePurpose === "BoxArt"
            )?.Uri;

            const formatUri = (uri?: string) => {
              if (!uri) return "";
              if (uri.startsWith("http://") || uri.startsWith("https://")) return uri;
              if (uri.startsWith("//")) return `https:${uri}`;
              return `https://${uri}`;
            };

            const coverUrl = formatUri(posterImg);
            const heroUrl = formatUri(heroImg) || coverUrl;
            const logoUrl = formatUri(logoImg);
            const iconUrl = formatUri(iconImg) || coverUrl;

            const gameKey = levelKeys.game("xbox", prod.ProductId);
            const existingGame = await gamesSublevel.get(gameKey).catch(() => null);

            const assetsPayload: ShopAssets & { updatedAt: number } = {
              updatedAt: Date.now(),
              objectId: prod.ProductId,
              shop: "xbox",
              title,
              iconUrl: iconUrl || null,
              libraryHeroImageUrl: heroUrl || coverUrl,
              libraryImageUrl: coverUrl || heroUrl,
              coverImageUrl: coverUrl,
              logoImageUrl: logoUrl || "",
              logoPosition: null,
              downloadSources: [],
            };
            await gamesShopAssetsSublevel.put(gameKey, assetsPayload);

            const gameRecord: Game = {
              ...(existingGame ?? {}),
              title,
              objectId: prod.ProductId,
              shop: "xbox",
              remoteId: existingGame?.remoteId ?? null,
              source: "xbox",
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
        } catch (err) {
          logger.warn(`[XboxCloud] Batch fetch failed for range ${i}..${i + batchSize}`, err);
        }
      }

      const allAccounts = this.storage.getXboxAccounts();
      const now = new Date().toISOString();
      if (allAccounts.length > 0) {
        for (const acc of allAccounts) {
          this.storage.addXboxAccount({
            ...acc,
            lastSyncAt: now,
            syncedGamesCount: count,
          });
        }
      } else {
        this.storage.setXbox({
          gamertag: "Xbox Cloud",
          lastSyncAt: now,
          syncedGamesCount: count,
        });
      }

      WindowManager.sendToAppWindows("on-library-batch-complete");
      WindowManager.sendToAppWindows("on-store-accounts-updated");
      logger.info(`[XboxCloud] Successfully synced ${count} games to library.`);
      return { syncedGamesCount: count };
    } finally {
      this.syncing = false;
    }
  }
}
