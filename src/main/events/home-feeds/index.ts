import { registerEvent } from "../register-event";
import {
  SteamFeedService,
  type SteamFeedCategory,
} from "@main/services/home-feeds/steam-feed-service";
import { SteamHeroFeedService } from "@main/services/home-feeds/steam-hero-feed-service";
import { DodiFeedService } from "@main/services/home-feeds/community-releases-feed-service";
import {
  SkidrowFeedService,
  type SkidrowTrendingPeriod,
} from "@main/services/home-feeds/community-trending-feed-service";
import { SkidrowCodexScraper } from "@main/services/home-feeds/community-source-scraper";
import {
  isSkidrowCodexSource,
  SkidrowCodexSourceService,
} from "@main/services/home-feeds/community-source-service";
import { AnkerGamesAuthService } from "@main/services/ankergames/ankergames-auth-service";
import {
  AnkerGamesSourceService,
  isAnkerGamesSource,
} from "@main/services/ankergames/ankergames-source-service";
import { GameUpdateChecker } from "@main/services/updates/game-update-checker";
import {
  cleanupSaveSafeRollback,
  rollbackSaveSafeSwap,
} from "@main/services/updates/save-safe-updater";
import { downloadSourcesSublevel, gamesSublevel } from "@main/level";
import { updateGameRecord } from "@main/services/game-record-updater";
import path from "node:path";
import { EpicFreeGamesService } from "@main/services/home-feeds/epic-free-games-service";

registerEvent(
  "getSteamFeeds",
  async (_event: Electron.IpcMainInvokeEvent, category: SteamFeedCategory) => {
    return SteamFeedService.getFeed(category);
  }
);

registerEvent(
  "getSteamFeaturedCarousel",
  async (_event: Electron.IpcMainInvokeEvent) => {
    return SteamFeedService.getFeaturedCarousel();
  }
);

registerEvent("getSteamHeroFeed", async (_event, category: unknown) => {
  if (category !== "most_played" && category !== "trending") return [];
  return SteamHeroFeedService.getFeed(category);
});

registerEvent("getDodiFeed", async (_event: Electron.IpcMainInvokeEvent) => {
  return DodiFeedService.getLatestRepacks();
});

registerEvent(
  "getSkidrowTrending",
  async (
    _event: Electron.IpcMainInvokeEvent,
    period: SkidrowTrendingPeriod
  ) => {
    return SkidrowFeedService.getTrending(period);
  }
);

registerEvent(
  "searchSkidrowCodex",
  async (_event: Electron.IpcMainInvokeEvent, query: string) => {
    return SkidrowCodexScraper.searchGames(query);
  }
);

registerEvent(
  "getSkidrowRepacksForGame",
  async (
    _event: Electron.IpcMainInvokeEvent,
    title: string,
    objectId?: string,
    shop?: string
  ) => {
    const allSources = await downloadSourcesSublevel.values().all();
    const skidrowSource = allSources.find(
      (s) => isSkidrowCodexSource(s) && s.isEnabled !== false
    );
    if (!skidrowSource) return [];
    return SkidrowCodexSourceService.getRepacksForGame({
      title,
      objectId,
      shop,
      source: skidrowSource,
    });
  }
);

registerEvent("getEpicFreeGames", async () => {
  return EpicFreeGamesService.getFreeGames();
});

registerEvent(
  "claimEpicFreeGame",
  async (
    _event: Electron.IpcMainInvokeEvent,
    pageUrl: string,
    gameTitle: string
  ) => {
    EpicFreeGamesService.openClaimWindow(pageUrl, gameTitle);
  }
);

registerEvent("connectAnkerGames", async () => {
  const status = await AnkerGamesAuthService.openLoginWindow();
  const allSources = await downloadSourcesSublevel.values().all();
  for (const src of allSources) {
    if (isAnkerGamesSource(src)) {
      await AnkerGamesSourceService.syncSource(src);
    }
  }
  return status;
});

registerEvent("disconnectAnkerGames", async () => {
  await AnkerGamesAuthService.disconnect();
});

registerEvent("getAnkerGamesAuthStatus", async () => {
  return AnkerGamesAuthService.getAuthStatus();
});

registerEvent(
  "getAnkerGamesRepacksForGame",
  async (_event: Electron.IpcMainInvokeEvent, title: string) => {
    const allSources = await downloadSourcesSublevel.values().all();
    const ankerSource = allSources.find(
      (s) => isAnkerGamesSource(s) && s.isEnabled !== false
    );
    if (!ankerSource) return [];
    return AnkerGamesSourceService.getRepacksForGame({
      title,
      source: ankerSource,
    });
  }
);

registerEvent("checkGameUpdates", async () => {
  return GameUpdateChecker.checkAllInstalledGames();
});

registerEvent(
  "rollbackGameUpdate",
  async (_event: Electron.IpcMainInvokeEvent, gameId: string) => {
    const game = await gamesSublevel.get(gameId).catch(() => null);
    if (!game?.executablePath || !game.updateRollbackPath) {
      throw new Error("Nenhum backup de rollback disponível para este jogo.");
    }
    const gameDir = path.dirname(game.executablePath);
    rollbackSaveSafeSwap({ gameDir, rollbackPath: game.updateRollbackPath });
    await updateGameRecord(gameId, {
      updateRollbackPath: null,
      updateAvailable: true,
    });
    return true;
  }
);

registerEvent(
  "cleanupGameUpdateBackup",
  async (_event: Electron.IpcMainInvokeEvent, gameId: string) => {
    const game = await gamesSublevel.get(gameId).catch(() => null);
    if (game?.updateRollbackPath) {
      cleanupSaveSafeRollback(game.updateRollbackPath);
      await updateGameRecord(gameId, { updateRollbackPath: null });
    }
    return true;
  }
);

registerEvent(
  "searchLocalCatalogueSources",
  async (
    _event: Electron.IpcMainInvokeEvent,
    params: {
      fingerprints: string[];
      title?: string;
      page: number;
      pageSize: number;
    }
  ) => {
    const fps = params.fingerprints.map((f) => f.toLowerCase());
    const tasks: Array<
      Promise<{
        edges: import("@types").CatalogueSearchResult[];
        count: number;
      }>
    > = [];

    if (fps.some((f) => f.includes("skidrowcodex"))) {
      tasks.push(
        SkidrowCodexSourceService.browseCatalogue({
          title: params.title,
          page: params.page,
          pageSize: params.pageSize,
        })
      );
    }

    if (fps.some((f) => f.includes("ankergames"))) {
      tasks.push(
        AnkerGamesSourceService.browseCatalogue({
          title: params.title,
          page: params.page,
          pageSize: params.pageSize,
        })
      );
    }

    const results = await Promise.all(tasks);
    return {
      edges: results.flatMap((r) => r.edges),
      count: results.reduce((sum, r) => sum + r.count, 0),
    };
  }
);
