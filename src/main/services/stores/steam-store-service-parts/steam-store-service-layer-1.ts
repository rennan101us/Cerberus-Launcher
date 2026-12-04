import { LoginSession } from "steam-session";
import type { Game, ShopAssets, SteamLoginSessionStatus, StoreAccount } from "@types";
import { gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { WindowManager } from "@main/services/window-manager";
import { StoreAccountStorage } from "../store-account-storage";
import { buildSteamCdnAssets, buildSteamIconUrl } from "@shared";

export class SteamStoreServiceImplLayer1 {
  protected readonly storage = new StoreAccountStorage();

  protected activeSession: LoginSession | null = null;

  protected authState: SteamLoginSessionStatus = {
    sessionId: "",
    status: "idle",
  };

  protected syncing = false;

  public getAccounts(): StoreAccount[] {
    const storedList = this.storage.getSteamAccounts();
    if (!storedList.length) {
      return [{ provider: "steam", connected: false }];
    }
    return storedList.map((stored) => ({
      provider: "steam",
      connected: true,
      accountId: stored.steamId64,
      accountName: stored.accountName,
      displayName: stored.displayName || stored.accountName,
      avatarUrl: stored.avatarUrl || null,
      lastSyncAt: stored.lastSyncAt,
      syncedGamesCount: stored.syncedGamesCount,
    }));
  }

  public getAccount(): StoreAccount {
    const list = this.getAccounts();
    return list[0] ?? { provider: "steam", connected: false };
  }

  public getRefreshToken(): string | null {
    return this.storage.getSteam()?.refreshToken ?? null;
  }

  public getAuthState(): SteamLoginSessionStatus {
    return this.authState;
  }

  protected setAuthState(next: SteamLoginSessionStatus) {
    this.authState = next;
    WindowManager.sendToAppWindows("on-steam-auth-state", next);
  }

  protected cleanupSession() {
    if (!this.activeSession) return;
    try {
      this.activeSession.cancelLoginAttempt();
    } catch {
      // ignore
    }
    this.activeSession.removeAllListeners();
    this.activeSession = null;
  }

  protected async syncSteamAchievementsInBackground(
    appIds: string[]
  ): Promise<void> {
    if (!appIds.length) return;
    try {
      const { fetchConnectedSteamAchievements } = await import(
        "@main/events/user/get-unlocked-achievements"
      );
      let updatedAny = false;
      for (const appId of appIds) {
        const live = await fetchConnectedSteamAchievements(appId).catch(
          () => []
        );
        if (!live.length) continue;
        const gameKey = levelKeys.game("steam", appId);
        const existing = await gamesSublevel.get(gameKey).catch(() => null);
        if (!existing) continue;
        const unlockedCount = live.filter((item) => item.unlocked).length;
        await gamesSublevel
          .put(gameKey, {
            ...existing,
            achievementCount: live.length,
            unlockedAchievementCount: unlockedCount,
          })
          .catch(() => {});
        updatedAny = true;
      }
      if (updatedAny) {
        WindowManager.sendToAppWindows("on-library-batch-complete");
      }
    } catch {
      // Best-effort background achievement sync
    }
  }

  public async syncLibrary(): Promise<{ syncedGamesCount: number }> {
    if (this.syncing) {
      return { syncedGamesCount: this.getAccount().syncedGamesCount ?? 0 };
    }
    const stored = this.storage.getSteam();
    if (!stored?.steamId64 || !stored.refreshToken) {
      throw new Error("Conta Steam não conectada.");
    }

    this.syncing = true;
    try {
      const { SteamSocialService } = await import("../../social/steam-social-service");
      const apps = await SteamSocialService.getOwnedApps();

      let count = 0;
      for (const app of apps) {
        const appId = String(app.appid);
        const title = app.name?.trim() || `Steam App ${appId}`;
        const gameKey = levelKeys.game("steam", appId);

        const existingGame = await gamesSublevel.get(gameKey).catch(() => null);
        const existingAssets = await gamesShopAssetsSublevel
          .get(gameKey)
          .catch(() => null);

        const cdn = buildSteamCdnAssets(appId, app.img_icon_url);
        const resolvedIcon = buildSteamIconUrl(
          appId,
          app.img_icon_url || existingAssets?.iconUrl || existingGame?.iconUrl
        );

        // Sanitize cover in case of stale unhashed 2x URLs that 404
        let finalCover = existingAssets?.coverImageUrl || cdn.coverImageUrl;
        if (finalCover.includes("library_600x900_2x.jpg")) {
          finalCover = cdn.coverImageUrl;
        }

        const assetsPayload: ShopAssets & { updatedAt: number } = {
          updatedAt: Date.now(),
          objectId: appId,
          shop: "steam",
          title: existingAssets?.title || title,
          iconUrl: resolvedIcon,
          libraryHeroImageUrl:
            existingAssets?.libraryHeroImageUrl || cdn.libraryHeroImageUrl,
          libraryImageUrl: finalCover,
          logoImageUrl: existingAssets?.logoImageUrl || cdn.logoImageUrl,
          logoPosition: existingAssets?.logoPosition ?? null,
          coverImageUrl: finalCover,
          downloadSources: existingAssets?.downloadSources ?? [],
        };
        await gamesShopAssetsSublevel.put(gameKey, assetsPayload);

        const gameRecord: Game = {
          ...(existingGame ?? {}),
          title: existingGame?.title || title,
          objectId: appId,
          shop: "steam",
          remoteId: existingGame?.remoteId ?? null,
          source: "steam",
          hasActiveSteamImport: true,
          isDeleted: false,
          iconUrl: resolvedIcon,
          libraryHeroImageUrl:
            existingGame?.libraryHeroImageUrl || cdn.libraryHeroImageUrl,
          logoImageUrl: existingGame?.logoImageUrl || cdn.logoImageUrl,
          playTimeInMilliseconds:
            existingGame?.playTimeInMilliseconds ||
            (app.playtime_forever ?? 0) * 60_000,
          steamPlayTimeInMilliseconds: (app.playtime_forever ?? 0) * 60_000,
          lastTimePlayed: existingGame?.lastTimePlayed ?? null,
          addedToLibraryAt: existingGame?.addedToLibraryAt ?? new Date(),
          executablePath: existingGame?.executablePath ?? null,
          executablePathUpdatedAt:
            existingGame?.executablePathUpdatedAt ?? null,
          launchOptions: existingGame?.launchOptions ?? null,
          favorite: existingGame?.favorite ?? false,
          automaticCloudSync: existingGame?.automaticCloudSync ?? false,
          hasManuallyUpdatedPlaytime:
            existingGame?.hasManuallyUpdatedPlaytime ?? false,
        };

        await gamesSublevel.put(gameKey, gameRecord);
        count++;
      }

      const latest = this.storage.getSteam();
      if (latest) {
        this.storage.setSteam({
          ...latest,
          lastSyncAt: new Date().toISOString(),
          syncedGamesCount: count,
        });
      }

      WindowManager.sendToAppWindows("on-library-batch-complete");
      WindowManager.sendToAppWindows("on-store-accounts-updated");

      // Background-sync Steam achievements so both Game Details and Achievements page show Steam games
      void this.syncSteamAchievementsInBackground(
        apps
          .slice()
          .sort((a, b) => (b.playtime_forever ?? 0) - (a.playtime_forever ?? 0))
          .slice(0, 30)
          .map((a) => String(a.appid))
      );

      return { syncedGamesCount: count };
    } finally {
      this.syncing = false;
    }
  }
}
