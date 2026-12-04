import type { ShopAssets } from "@types";
import { logger } from "@main/services/logger";
import { NxCompatibilityService } from "@main/services/nxnative/nx-compatibility-service";
import { ExtensionRegistry } from "@main/services/extensions";
import type { ExtensionFeedItem } from "@main/services/extensions";
import { ExternalProviderService } from "@main/services/providers/external-provider-service";

export type SkidrowTrendingPeriod =
  | "weekly"
  | "monthly"
  | "quarterly"
  | "yearly"
  | "alltime";

class SkidrowFeedServiceImpl {
  private cache = new Map<
    SkidrowTrendingPeriod,
    { data: ShopAssets[]; timestamp: number }
  >();
  private readonly CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

  public cleanSkidrowTitle(rawTitle: string): string {
    return rawTitle
      .replace(/^Protected:\s*/i, "")
      .replace(
        /\s*-\s*(?:RUNE|CODEX|EMPRESS|GOLDBERG|TENOKE|SKIDROW|FLT|CPY|P2P|DODI|FITGIRL).*$/i,
        ""
      )
      .replace(/\s*\+.*$/i, "")
      .replace(/\s+v?\d+(?:\.\d+)+\b/gi, "")
      .replace(/\s*–\s*/g, " - ")
      .trim();
  }

  public async getTrending(
    period: SkidrowTrendingPeriod
  ): Promise<ShopAssets[]> {
    const cached = this.cache.get(period);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.data;
    }

    try {
      const externalItems = await ExternalProviderService.getTrendingFeed(period);
      if (externalItems.length > 0) {
        this.cache.set(period, {
          data: externalItems as ShopAssets[],
          timestamp: Date.now(),
        });
        return externalItems as ShopAssets[];
      }

      let parsed: ExtensionFeedItem[] = [];

      if (ExtensionRegistry.hasExtension("community-trending-feed")) {
        parsed = await ExtensionRegistry.getFeed(
          "community-trending-feed",
          period
        );
      }

      if (!parsed.length) {
        return cached?.data ?? [];
      }

      const results: ShopAssets[] = [];
      for (const item of parsed.slice(0, 16)) {
        const title = item.cleanTitle || this.cleanSkidrowTitle(item.title);
        const steamAppId = await NxCompatibilityService.findVerifiedSteamAppId(
          title
        ).catch(() => null);

        const objectId =
          steamAppId ??
          `skidrow-${encodeURIComponent(title.toLowerCase().replace(/\s+/g, "-"))}`;
        const coverImageUrl = steamAppId
          ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_600x900.jpg`
          : item.imageUrl || null;
        const heroImageUrl = steamAppId
          ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_hero.jpg`
          : item.imageUrl || null;

        results.push({
          objectId,
          shop: steamAppId ? "steam" : "custom",
          title,
          iconUrl: coverImageUrl,
          libraryImageUrl: coverImageUrl,
          libraryHeroImageUrl: heroImageUrl,
          logoImageUrl: null,
          logoPosition: null,
          coverImageUrl,
          downloadSources: ["SKiDROW CODEX"],
        });
      }

      this.cache.set(period, { data: results, timestamp: Date.now() });
      return results;
    } catch (err) {
      logger.error(
        `[SkidrowFeedService] Failed to load ${period} via extension`,
        err
      );
      return cached?.data ?? [];
    }
  }
}

export const SkidrowFeedService = new SkidrowFeedServiceImpl();
