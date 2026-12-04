import type { ShopAssets } from "@types";
import { logger } from "@main/services/logger";
import { NxCompatibilityService } from "@main/services/nxnative/nx-compatibility-service";
import { IgdbService } from "@main/services/igdb-service";
import { ExtensionRegistry } from "@main/services/extensions";
import type { ExtensionFeedItem } from "@main/services/extensions";
import { ExternalProviderService } from "@main/services/providers/external-provider-service";
import { fetchSteamBatchAssets } from "./steam-vertical-assets";

export interface DodiRepackItem {
  title: string;
  cleanTitle: string;
  link: string;
  pubDate?: string;
}

class DodiFeedServiceImpl {
  private cache: { data: ShopAssets[]; timestamp: number } | null = null;
  private readonly CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

  public cleanDodiTitle(rawTitle: string): string {
    let cleaned = rawTitle
      .replace(/<!\[CDATA\[(.*?)\]\]>/g, "$1")
      .replace(/&#8211;/g, "-")
      .replace(/&#8217;/g, "'")
      .replace(/&#038;|&amp;/g, "&")
      .replace(/^\s*\d+\s*-\s*/, "")
      .replace(/\s*\[[^\]]*\]/g, "")
      .replace(/\s*\([^)]*\)/g, "")
      .replace(
        /\s*[–-]\s*(?:v\d|Build|Update|All DLC|MULTi|Deluxe|Complete|Ultimate|Definitive|Gold|GOTY|Edition|Repack).*$/i,
        ""
      )
      .replace(/\s*–\s*/g, " - ");

    // Handle scene/dot-separated titles like "WARNO.Tropic.Storm.v210942.MULTi6.REPACK-KaOs"
    if (!cleaned.includes(" ") && cleaned.includes(".")) {
      cleaned = cleaned
        .replace(/\.(?:v\d|Build|Update|MULTi|REPACK|KaOs|DODI).*$/i, "")
        .replace(/\./g, " ");
    }

    return cleaned.replace(/\s+/g, " ").trim();
  }

  public async getLatestRepacks(): Promise<ShopAssets[]> {
    if (this.cache && Date.now() - this.cache.timestamp < this.CACHE_TTL_MS) {
      return this.cache.data;
    }

    try {
      const externalItems = await ExternalProviderService.getLatestFeed();
      if (externalItems.length > 0) {
        this.cache = { data: externalItems as ShopAssets[], timestamp: Date.now() };
        return externalItems as ShopAssets[];
      }

      let parsed: ExtensionFeedItem[] = [];
      const feedExtensionId = ExtensionRegistry.hasExtension(
        "community-releases-feed"
      )
        ? "community-releases-feed"
        : null;

      if (feedExtensionId) {
        parsed = await ExtensionRegistry.getFeed(feedExtensionId);
      }

      if (!parsed.length) {
        return this.cache?.data ?? [];
      }

      const resolvedEntries = await Promise.all(
        parsed.slice(0, 16).map(async (item) => {
          const title = item.cleanTitle || this.cleanDodiTitle(item.title);
          const steamAppId =
            await NxCompatibilityService.findVerifiedSteamAppId(title).catch(
              () => null
            );
          return { title, steamAppId };
        })
      );

      const batchAssets = await fetchSteamBatchAssets(
        resolvedEntries
          .map((e) => e.steamAppId)
          .filter((id): id is string => Boolean(id))
      );

      const results: ShopAssets[] = [];
      for (const { title, steamAppId } of resolvedEntries) {
        let coverUrl: string | null = null;
        let landscapeUrl: string | null = null;
        let heroUrl: string | null = null;
        let objectId = steamAppId ?? "";

        if (steamAppId) {
          const assets = batchAssets.get(steamAppId);
          coverUrl =
            assets?.verticalCoverUrl ||
            `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_600x900_2x.jpg`;
          landscapeUrl =
            assets?.landscapeCoverUrl ||
            `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`;
          heroUrl =
            assets?.heroUrl ||
            `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_hero.jpg`;
        } else {
          const igdb = await IgdbService.fetchGameDetailsByTitle(
            title,
            "any"
          ).catch(() => null);
          coverUrl = igdb?.coverUrl ?? null;
          landscapeUrl = igdb?.heroUrl ?? coverUrl;
          heroUrl = igdb?.heroUrl ?? coverUrl;
          objectId = `dodi-${encodeURIComponent(title.toLowerCase().replace(/\s+/g, "-"))}`;
        }

        results.push({
          objectId: objectId || `dodi-${title}`,
          shop: steamAppId ? "steam" : "custom",
          title,
          iconUrl: landscapeUrl ?? coverUrl,
          libraryImageUrl: landscapeUrl ?? coverUrl,
          libraryHeroImageUrl: heroUrl,
          logoImageUrl: null,
          logoPosition: null,
          coverImageUrl: coverUrl,
          downloadSources: ["Game Repacks (New DODI)"],
        });
      }

      this.cache = { data: results, timestamp: Date.now() };
      return results;
    } catch (err) {
      logger.error(
        "[DodiFeedService] Failed to fetch Game Repacks (New DODI) feed",
        err
      );
      return this.cache?.data ?? [];
    }
  }
}

export const DodiFeedService = new DodiFeedServiceImpl();
