import fs from "node:fs";
import type { StoreLibraryGame } from "@types";
import { gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { WindowManager } from "@main/services/window-manager";
import { SteamStoreServiceImplLayer2 } from "./steam-store-service-parts/steam-store-service-layer-2";

export class SteamStoreServiceImpl extends SteamStoreServiceImplLayer2 {
  public async disconnect(steamId64?: string): Promise<void> {
    this.cleanupSession();
    try {
      const { SteamSocialService } = await import(
        "../social/steam-social-service"
      );
      await SteamSocialService.disconnect();
    } catch {
      // ignore
    }

    if (steamId64) {
      this.storage.removeSteamAccount(steamId64);
    } else {
      this.storage.setSteam(null);
    }
    this.setAuthState({ sessionId: "", status: "idle" });
    WindowManager.sendToAppWindows("on-store-accounts-updated");
  }

  public async getOwnedGames(): Promise<StoreLibraryGame[]> {
    const results: StoreLibraryGame[] = [];
    for await (const [, game] of gamesSublevel.iterator()) {
      if (game.isDeleted) continue;
      if (game.shop !== "steam" && !game.hasActiveSteamImport) continue;
      const assets = await gamesShopAssetsSublevel
        .get(levelKeys.game(game.shop, game.objectId))
        .catch(() => null);
      results.push({
        provider: "steam",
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
        playtimeMinutes: Math.round(
          (game.steamPlayTimeInMilliseconds ?? 0) / 60_000
        ),
      });
    }
    return results;
  }
}

export const SteamStoreService = new SteamStoreServiceImpl();
