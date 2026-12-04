import axios from "axios";
import { NxCompatibilityService } from "@main/services/nxnative/nx-compatibility-service";
import { IgdbService } from "@main/services/igdb-service";
import { MacNativeCatalogueServiceLayer3 } from "./catalogue/mac-catalogue-layer-3";
import { BROWSER_UA } from "./catalogue/mac-catalogue-shared";
export * from "./catalogue/mac-catalogue-shared";

export class MacNativeCatalogueService extends MacNativeCatalogueServiceLayer3 {
  public static async resolveVerticalCover(
    title: string,
    objectId: string
  ): Promise<string | null> {
    if (this.verticalCoverCache.has(objectId)) {
      return this.verticalCoverCache.get(objectId) ?? null;
    }

    const cleanTitle = this.cleanGameTitleForSearch(title);
    if (!cleanTitle) {
      this.verticalCoverCache.set(objectId, null);
      return null;
    }

    // 1. Try finding verified Steam App ID via NxCompatibilityService
    try {
      const steamAppId =
        await NxCompatibilityService.findVerifiedSteamAppId(cleanTitle);
      if (steamAppId) {
        const coverUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_600x900.jpg`;
        this.verticalCoverCache.set(objectId, coverUrl);
        return coverUrl;
      }
    } catch {
      // Continue to next fallback
    }

    // 2. Try Steam store search directly
    try {
      const res = await axios.get<{
        total?: number;
        items?: Array<{ id: number; name: string }>;
      }>(
        `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
          cleanTitle
        )}&l=english&cc=US`,
        {
          headers: { "User-Agent": BROWSER_UA },
          timeout: 6000,
        }
      );
      if (res.data?.items && res.data.items.length > 0) {
        const lowerClean = cleanTitle.toLowerCase();
        const match =
          res.data.items.find((it) => it.name.toLowerCase() === lowerClean) ??
          res.data.items[0];

        if (match?.id) {
          const coverUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${match.id}/library_600x900.jpg`;
          this.verticalCoverCache.set(objectId, coverUrl);
          return coverUrl;
        }
      }
    } catch {
      // Continue to next fallback
    }

    // 3. Try IGDB
    try {
      const igdb = await IgdbService.fetchGameDetailsByTitle(
        cleanTitle,
        "mac_native"
      );
      if (igdb?.coverUrl) {
        this.verticalCoverCache.set(objectId, igdb.coverUrl);
        return igdb.coverUrl;
      }
    } catch {
      // Ignore
    }

    this.verticalCoverCache.set(objectId, null);
    return null;
  }

  public static async resolveVerticalCoversBatch(
    items: Array<{ title: string; objectId: string }>
  ): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    if (!Array.isArray(items) || items.length === 0) return result;

    const chunkSize = 6;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (item) => {
          try {
            const cover = await this.resolveVerticalCover(
              item.title,
              item.objectId
            );
            if (cover) {
              result[item.objectId] = cover;
            }
          } catch {
            // Ignore
          }
        })
      );
    }

    return result;
  }
}
