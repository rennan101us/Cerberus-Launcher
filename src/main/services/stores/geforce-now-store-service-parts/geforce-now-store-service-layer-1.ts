import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { StoreAccountStorage } from "../store-account-storage";
import { GEFORCE_NOW_PARTITION } from "@main/services/cloud-streaming/embedded-cloud-player";
import { MacOsAwdlGuard } from "@main/services/cloud-streaming/macos-awdl-guard";
import type { Game, GeForceNowSettings, ShopAssets, StoreAccount } from "@types";
import { extractSteamAppIdFromUrl, type GeForceNowCatalogItem } from "../geforce-now-helpers";
import { GFN_PUBLIC_CATALOG_URL, MAX_CATALOG_GAMES, FALLBACK_GFN_TITLES } from "./geforce-now-store-service-shared";

export class GeForceNowStoreServiceImplLayer1 {
  protected readonly storage = new StoreAccountStorage();

  protected syncing = false;

  public getAccounts(): StoreAccount[] {
    const storedList = this.storage
      .getGeForceNowAccounts()
      .filter((a) => Boolean(a.accountName?.trim()));
    if (!storedList.length) {
      return [{ provider: "geforce_now", connected: false }];
    }
    return storedList.map((stored, index) => ({
      provider: "geforce_now",
      connected: true,
      accountId: stored.accountName,
      accountName: stored.accountName,
      displayName: stored.accountName,
      avatarUrl:
        stored.avatarUrl ||
        `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(stored.accountName)}&backgroundColor=76b900`,
      lastSyncAt: stored.lastSyncAt,
      syncedGamesCount: stored.syncedGamesCount,
      isPrimary: index === 0,
      partition: stored.partition || GEFORCE_NOW_PARTITION,
    }));
  }

  public getAccount(): StoreAccount {
    const list = this.getAccounts();
    return list[0] ?? { provider: "geforce_now", connected: false };
  }

  public getSettings(): GeForceNowSettings {
    return this.storage.getGeForceNowSettings();
  }

  public updateSettings(partial: Partial<GeForceNowSettings>): GeForceNowSettings {
    return this.storage.setGeForceNowSettings(partial);
  }

  public async getAwdlStatus() {
    return MacOsAwdlGuard.getStatus();
  }

  public async syncLibrary(): Promise<{ syncedGamesCount: number }> {
    if (this.syncing) {
      return { syncedGamesCount: this.getAccount().syncedGamesCount ?? 0 };
    }

    this.syncing = true;
    try {
      logger.info("[GeForceNOW] Fetching official GeForce NOW catalog...");
      let catalog: GeForceNowCatalogItem[] = [];

      try {
        const response = await fetch(GFN_PUBLIC_CATALOG_URL, {
          headers: { "User-Agent": "CerberusLauncher/1.0" },
        });
        if (response.ok) {
          const raw = (await response.json()) as GeForceNowCatalogItem[];
          if (Array.isArray(raw) && raw.length > 0) {
            catalog = raw;
          }
        }
      } catch (err) {
        logger.warn("[GeForceNOW] Public catalog fetch failed, using fallback", err);
      }

      if (catalog.length === 0) {
        catalog = FALLBACK_GFN_TITLES;
      }

      // Collect normalized titles of games already in user's Steam/Epic/GOG library
      // so we prioritize GFN-supported titles the user actually owns!
      const ownedTitles = new Set<string>();
      try {
        for await (const [, game] of gamesSublevel.iterator()) {
          if (
            game &&
            !game.isDeleted &&
            game.shop !== "geforce_now" &&
            game.title
          ) {
            ownedTitles.add(game.title.trim().toLowerCase());
          }
        }
      } catch {
        // ignore iterator errors
      }

      const available = catalog.filter(
        (item) =>
          item &&
          item.id != null &&
          item.title &&
          (!item.status || item.status === "AVAILABLE")
      );

      // Deduplicate by normalized title, preferring Steam variant for crisp box art
      const deduped = new Map<string, GeForceNowCatalogItem>();
      for (const item of available) {
        const key = item.title.trim().toLowerCase();
        const prev = deduped.get(key);
        if (!prev || (!prev.steamUrl && item.steamUrl)) {
          deduped.set(key, item);
        }
      }

      const prioritized = Array.from(deduped.values()).sort((a, b) => {
        const aOwned = ownedTitles.has(a.title.trim().toLowerCase()) ? 1 : 0;
        const bOwned = ownedTitles.has(b.title.trim().toLowerCase()) ? 1 : 0;
        if (aOwned !== bOwned) return bOwned - aOwned;

        const aSteam = extractSteamAppIdFromUrl(a.steamUrl) ? 1 : 0;
        const bSteam = extractSteamAppIdFromUrl(b.steamUrl) ? 1 : 0;
        if (aSteam !== bSteam) return bSteam - aSteam;

        const aOpt = a.isFullyOptimized ? 1 : 0;
        const bOpt = b.isFullyOptimized ? 1 : 0;
        return bOpt - aOpt;
      });

      const selected = prioritized.slice(0, MAX_CATALOG_GAMES);
      let count = 0;

      for (const item of selected) {
        const objectId = String(item.id);
        const title = item.title.trim();
        const steamAppId = extractSteamAppIdFromUrl(item.steamUrl);

        const coverUrl = steamAppId
          ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_600x900.jpg`
          : "";
        const heroUrl = steamAppId
          ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_hero.jpg`
          : coverUrl;
        const logoUrl = steamAppId
          ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/logo.png`
          : "";

        const gameKey = levelKeys.game("geforce_now", objectId);
        const existingGame = await gamesSublevel.get(gameKey).catch(() => null);

        const assetsPayload: ShopAssets & { updatedAt: number } = {
          updatedAt: Date.now(),
          objectId,
          shop: "geforce_now",
          title,
          iconUrl: coverUrl || null,
          libraryHeroImageUrl: heroUrl || coverUrl,
          libraryImageUrl: coverUrl || heroUrl,
          coverImageUrl: coverUrl,
          logoImageUrl: logoUrl,
          logoPosition: null,
          downloadSources: [],
        };
        await gamesShopAssetsSublevel.put(gameKey, assetsPayload);

        const gameRecord: Game = {
          ...(existingGame ?? {}),
          title,
          objectId,
          shop: "geforce_now",
          remoteId: existingGame?.remoteId ?? null,
          source: "geforce_now",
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
          hasManuallyUpdatedPlaytime:
            existingGame?.hasManuallyUpdatedPlaytime ?? false,
        };

        await gamesSublevel.put(gameKey, gameRecord);
        count++;
      }

      const now = new Date().toISOString();
      const existingAccounts = this.storage.getGeForceNowAccounts();
      if (existingAccounts.length > 0) {
        for (const acc of existingAccounts) {
          this.storage.addGeForceNowAccount({
            ...acc,
            lastSyncAt: now,
            syncedGamesCount: count,
            partition: acc.partition || GEFORCE_NOW_PARTITION,
          });
        }
      } else {
        this.storage.addGeForceNowAccount({
          accountName: "NVIDIA GeForce NOW",
          lastSyncAt: now,
          syncedGamesCount: count,
          partition: GEFORCE_NOW_PARTITION,
        });
      }

      WindowManager.sendToAppWindows("on-library-batch-complete");
      WindowManager.sendToAppWindows("on-store-accounts-updated");
      logger.info(`[GeForceNOW] Synced ${count} games to library.`);
      return { syncedGamesCount: count };
    } finally {
      this.syncing = false;
    }
  }
}
