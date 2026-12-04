import type {
  MacCompatibilityComment,
  MacCompatibilityRating,
  MacCompatibilityReport,
} from "@types";
import { gamesSublevel, macCompatibilityCacheSublevel } from "@main/level";
import { logger } from "../logger";
import { CrossOverCompatibilityServiceLayer3 } from "./compatibility/crossover-compat-layer-3";
import { CACHE_TTL_MS } from "./compatibility/crossover-compat-shared";
export * from "./compatibility/crossover-compat-shared";

export class CrossOverCompatibilityService extends CrossOverCompatibilityServiceLayer3 {
  public static async getCompatibilityReport(options: {
    gameTitle: string;
    steamAppId?: string | null;
    forceRefresh?: boolean;
  }): Promise<MacCompatibilityReport> {
    const { gameTitle, steamAppId, forceRefresh = false } = options;
    const cacheKey = this.getCacheKey(gameTitle, steamAppId);

    if (!forceRefresh) {
      const cached = await macCompatibilityCacheSublevel
        .get(cacheKey)
        .catch(() => null);
      if (cached && Date.now() - cached.updatedAt < CACHE_TTL_MS) {
        return cached;
      }
    }

    const [mgdb, cw, agw] = await Promise.all([
      this.fetchMacGamingDbData(gameTitle, steamAppId),
      this.fetchCodeWeaversData(gameTitle),
      this.fetchAppleGamingWikiData(gameTitle),
    ]);

    const comments: MacCompatibilityComment[] = [...mgdb.comments];
    if (agw.comment) {
      comments.unshift(agw.comment);
    }

    const overallRating: MacCompatibilityRating =
      mgdb.rating !== "UNKNOWN"
        ? mgdb.rating
        : cw.rating !== "UNKNOWN"
          ? cw.rating
          : agw.rating;

    const report: MacCompatibilityReport = {
      gameTitle,
      steamAppId: steamAppId ?? null,
      overallRating,
      summaryText: mgdb.summaryText,
      medianFps: mgdb.medianFps,
      crossoverReportCount: mgdb.crossoverReportCount,
      totalReportCount: mgdb.totalReportCount,
      latestCrossoverVersion: mgdb.latestCrossoverVersion,
      chipsets: mgdb.chipsets,
      recommendedSettings: this.inferRecommendedSettings(comments),
      sources: {
        macgamingdb: {
          id: "macgamingdb",
          name: "MacGamingDB",
          url: mgdb.url,
          ratingLabel:
            mgdb.rating !== "UNKNOWN" ? mgdb.rating.replace("_", " ") : null,
          found: mgdb.found,
        },
        codeweavers: {
          id: "codeweavers",
          name: "Base BloodWine",
          url: cw.url,
          ratingLabel: cw.ratingLabel,
          found: cw.found,
        },
        applegamingwiki: {
          id: "applegamingwiki",
          name: "AppleGamingWiki",
          url: agw.url,
          ratingLabel: agw.ratingLabel,
          found: agw.found,
        },
      },
      comments,
      updatedAt: Date.now(),
    };

    await macCompatibilityCacheSublevel.put(cacheKey, report).catch((err) => {
      logger.warn("[CrossOverCompatibility] Failed to save cache entry", err);
    });

    return report;
  }

  public static async syncLibraryCompatibility(maxPerRun = 5): Promise<void> {
    if (process.platform !== "darwin" || this.syncInFlight) return;
    this.syncInFlight = true;

    try {
      const games = await gamesSublevel.values().all();
      let updated = 0;

      for (const game of games) {
        if (updated >= maxPerRun) break;
        if (game.isDeleted || !game.title) continue;

        const steamAppId = game.shop === "steam" ? game.objectId : null;
        const cacheKey = this.getCacheKey(game.title, steamAppId);
        const cached = await macCompatibilityCacheSublevel
          .get(cacheKey)
          .catch(() => null);

        if (!cached || Date.now() - cached.updatedAt >= CACHE_TTL_MS) {
          await this.getCompatibilityReport({
            gameTitle: game.title,
            steamAppId,
            forceRefresh: true,
          });
          updated += 1;
        }
      }

      if (updated > 0) {
        logger.info(
          `[CrossOverCompatibility] Background sync refreshed ${updated} game compatibility report(s).`
        );
      }
    } catch (error) {
      logger.warn("[CrossOverCompatibility] Background sync error", error);
    } finally {
      this.syncInFlight = false;
    }
  }
}
