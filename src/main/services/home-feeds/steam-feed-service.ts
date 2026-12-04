import axios from "axios";
import type { ShopAssets } from "@types";
import { logger } from "@main/services/logger";
import {
  downloadSourcesSublevel,
  gamesShopAssetsSublevel,
  levelKeys,
} from "@main/level";
import {
  fetchSteamBatchAssets,
  type ResolvedSteamStoreAssets,
} from "./steam-vertical-assets";

interface SteamFeaturedItem {
  id: number;
  name: string;
  type?: number;
  header_image?: string;
  large_capsule_image?: string;
  small_capsule_image?: string;
  currency?: string;
  final_price?: number;
  discounted?: boolean;
  discount_percent?: number;
}

const HARDWARE_APP_IDS = new Set([
  1675200, 593110, 2073850, 1059550, 1059530, 1059570, 353370, 353380, 1901950,
]);

function isHardwareOrNonGame(it: SteamFeaturedItem): boolean {
  if (it.type !== undefined && it.type !== 0) return true;
  if (HARDWARE_APP_IDS.has(it.id)) return true;
  const name = String(it.name || "").toLowerCase();
  return /\b(steam deck|docking station|valve index|soundtrack|controller|headset|hardware|vr kit|carrying case|power supply|base station)\b/i.test(
    name
  );
}

export interface SteamFeaturedCarouselItem {
  id: number;
  name: string;
  headerImage: string;
  heroImage: string;
  discounted: boolean;
  discountPercent: number;
  finalPriceFormatted: string;
}

export type SteamFeedCategory =
  | "featured"
  | "top_sellers"
  | "new_releases"
  | "coming_soon"
  | "concurrent_players"
  | "most_played"
  | "steam250_top";

class SteamFeedServiceImpl {
  private cache = new Map<
    SteamFeedCategory,
    { data: ShopAssets[]; timestamp: number }
  >();
  private readonly CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutes

  private async mapItemToShopAssets(
    item: SteamFeaturedItem,
    resolvedAssets?: ResolvedSteamStoreAssets
  ): Promise<ShopAssets> {
    const objectId = String(item.id);
    const verticalCoverUrl =
      resolvedAssets?.verticalCoverUrl ||
      `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${objectId}/library_600x900_2x.jpg`;
    const landscapeCoverUrl =
      resolvedAssets?.landscapeCoverUrl ||
      item.large_capsule_image ||
      item.header_image ||
      `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${objectId}/header.jpg`;
    const heroImageUrl =
      resolvedAssets?.heroUrl ||
      item.header_image ||
      item.large_capsule_image ||
      `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${objectId}/library_hero.jpg`;

    let downloadSources: string[] = [];
    try {
      const cached = await gamesShopAssetsSublevel.get(
        levelKeys.game("steam", objectId)
      );
      if (cached?.downloadSources && cached.downloadSources.length > 0) {
        downloadSources = cached.downloadSources;
      }
    } catch {}

    if (
      downloadSources.length === 0 &&
      (objectId === "3240220" ||
        objectId === "271590" ||
        item.name?.toLowerCase().includes("grand theft auto"))
    ) {
      downloadSources = ["FitGirl", "DODI", "SkidrowCodex"];
    }

    if (downloadSources.length === 0) {
      try {
        const sources = await downloadSourcesSublevel.values().all();
        const active = sources.filter((s) => s.status !== "DEAD");
        if (active.length > 0) {
          downloadSources = active.slice(0, 3).map((s) => s.name);
        }
      } catch {}
    }

    return {
      objectId,
      shop: "steam",
      title: item.name,
      iconUrl: item.small_capsule_image ?? null,
      libraryImageUrl: landscapeCoverUrl,
      libraryHeroImageUrl: heroImageUrl,
      logoImageUrl: null,
      logoPosition: null,
      coverImageUrl: verticalCoverUrl,
      downloadSources,
    };
  }

  public async getFeed(category: SteamFeedCategory): Promise<ShopAssets[]> {
    const cached = this.cache.get(category);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.data;
    }

    try {
      let rawItems: SteamFeaturedItem[] = [];

      if (category === "featured") {
        const res = await axios.get(
          "https://store.steampowered.com/api/featured/?l=brazilian",
          {
            timeout: 10000,
          }
        );
        rawItems = res.data?.featured_win || res.data?.large_capsules || [];
      } else if (
        category === "concurrent_players" ||
        category === "most_played"
      ) {
        const endpoint =
          category === "concurrent_players"
            ? "https://api.steampowered.com/ISteamChartsService/GetGamesByConcurrentPlayers/v1/"
            : "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/";
        const res = await axios.get(endpoint, { timeout: 10000 });
        const ranks: Array<{ appid?: number }> =
          res.data?.response?.ranks || [];
        const appIds = ranks
          .map((r) => Number(r.appid))
          .filter(
            (id) => Number.isFinite(id) && id > 0 && !HARDWARE_APP_IDS.has(id)
          )
          .slice(0, 18);

        const resolved = await Promise.all(
          appIds.map(async (id): Promise<SteamFeaturedItem> => {
            try {
              const detailRes = await axios.get(
                `https://store.steampowered.com/api/appdetails?appids=${id}&l=brazilian`,
                { timeout: 6000 }
              );
              const detail = detailRes.data?.[String(id)]?.data;
              return {
                id,
                name: detail?.name || `Steam App ${id}`,
                header_image: detail?.header_image,
              };
            } catch {
              return { id, name: `Steam App ${id}` };
            }
          })
        );
        rawItems = resolved.filter((it) => !isHardwareOrNonGame(it));
      } else if (category === "steam250_top") {
        const { getSteam250List } = await import("@main/services/steam-250");
        const list = await getSteam250List();
        rawItems = list
          .map((g) => ({
            id: Number(g.objectId),
            name: g.title,
          }))
          .filter(
            (it) =>
              Number.isFinite(it.id) && it.id > 0 && !isHardwareOrNonGame(it)
          );
      } else {
        const res = await axios.get(
          "https://store.steampowered.com/api/featuredcategories/?l=brazilian",
          { timeout: 10000 }
        );
        const catObj = res.data?.[category];
        rawItems = catObj?.items || [];
      }

      if (category === "top_sellers") {
        rawItems = rawItems.filter((it) => !isHardwareOrNonGame(it));
      }

      // Deduplicate items by ID
      const seenIds = new Set<number>();
      const deduplicated: SteamFeaturedItem[] = [];
      for (const it of rawItems) {
        if (!it || !it.id) continue;
        if (!seenIds.has(it.id)) {
          seenIds.add(it.id);
          deduplicated.push(it);
        }
      }

      const slice = deduplicated.slice(0, 18);
      const batchAssets = await fetchSteamBatchAssets(slice.map((it) => it.id));
      const data = await Promise.all(
        slice.map((it) =>
          this.mapItemToShopAssets(it, batchAssets.get(String(it.id)))
        )
      );
      this.cache.set(category, { data, timestamp: Date.now() });
      return data;
    } catch (err) {
      logger.error(`[SteamFeedService] Failed to load ${category}`, err);
      return cached?.data ?? [];
    }
  }

  public async getFeaturedCarousel(): Promise<SteamFeaturedCarouselItem[]> {
    try {
      const res = await axios.get(
        "https://store.steampowered.com/api/featured/?l=brazilian",
        {
          timeout: 10000,
        }
      );
      const items: SteamFeaturedItem[] =
        res.data?.featured_win || res.data?.large_capsules || [];
      const seen = new Set<number>();
      const result: SteamFeaturedCarouselItem[] = [];

      for (const it of items) {
        if (!it || !it.id || seen.has(it.id)) continue;
        seen.add(it.id);

        const idStr = String(it.id);
        const headerImage =
          it.large_capsule_image ||
          it.header_image ||
          `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${idStr}/header.jpg`;
        const heroImage =
          it.header_image ||
          it.large_capsule_image ||
          `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${idStr}/library_hero.jpg`;

        let formattedPrice = "";
        if (it.final_price !== undefined && it.final_price > 0) {
          formattedPrice = `R$ ${(it.final_price / 100).toFixed(2).replace(".", ",")}`;
        } else if (it.final_price === 0) {
          formattedPrice = "Gratuito para Jogar";
        }

        result.push({
          id: it.id,
          name: it.name,
          headerImage,
          heroImage,
          discounted: Boolean(it.discounted),
          discountPercent: it.discount_percent ?? 0,
          finalPriceFormatted: formattedPrice,
        });

        if (result.length >= 10) break;
      }
      return result;
    } catch (err) {
      logger.error("[SteamFeedService] Failed to load featured carousel", err);
      return [];
    }
  }
}

export const SteamFeedService = new SteamFeedServiceImpl();
