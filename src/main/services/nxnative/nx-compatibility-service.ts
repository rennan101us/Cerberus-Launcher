import { HydraApi } from "@main/services/hydra-api";
import { NxArtworkService } from "./nx-artwork-service";
import { scoreSwitchTitleMatch } from "./nx-core-parsers";
import { NxCompatibilityServiceLayer5 } from "./compatibility/nx-compat-layer-5";
export * from "./compatibility/nx-compat-shared";

export class NxCompatibilityService extends NxCompatibilityServiceLayer5 {
  public static async findVerifiedSteamAppId(
    switchTitle: string
  ): Promise<string | null> {
    const cleanTitle = this.stripRegionalSuffix(switchTitle).trim();
    if (!cleanTitle) return null;

    const cacheKey = this.strictAlphaNum(cleanTitle);
    if (this.verifiedSteamAppIdCache.has(cacheKey)) {
      return this.verifiedSteamAppIdCache.get(cacheKey) ?? null;
    }

    try {
      const suggestions = await HydraApi.get<
        Array<{ objectId: string; title: string; shop?: string }>
      >(
        "/catalogue/search/suggestions",
        { query: cleanTitle, limit: 8, shop: "steam" },
        { needsAuth: false }
      );
      if (Array.isArray(suggestions)) {
        let bestAppId: string | null = null;
        let bestScore = 0;
        for (const candidate of suggestions) {
          if (!candidate?.objectId || !candidate?.title) continue;
          const score = scoreSwitchTitleMatch(cleanTitle, candidate.title);
          if (score >= 0.88 && score > bestScore) {
            bestScore = score;
            bestAppId = String(candidate.objectId);
          }
        }
        this.verifiedSteamAppIdCache.set(cacheKey, bestAppId);
        return bestAppId;
      }
    } catch {
      // Network or API unavailable; do not cache failure permanently
      return null;
    }

    this.verifiedSteamAppIdCache.set(cacheKey, null);
    return null;
  }

  public static async findTitleIdByName(
    gameName: string
  ): Promise<string | null> {
    const norm = this.strictAlphaNum(gameName);
    if (!norm) return null;

    const tsvMap = await this.loadLocalGameTsvTitleMap();
    for (const [tid, officialName] of tsvMap.entries()) {
      if (this.strictAlphaNum(officialName) === norm) {
        return tid;
      }
    }

    const { games } = await this.getCompatibleGames(false);
    for (const g of games) {
      if (this.strictAlphaNum(g.title) === norm) {
        return g.titleId.toUpperCase();
      }
    }

    const artworkDb = await this.loadArtworkDatabase();
    for (const [tid, entry] of Object.entries(artworkDb)) {
      if (entry.name && this.strictAlphaNum(entry.name) === norm) {
        return tid.toUpperCase();
      }
    }

    let bestTid: string | null = null;
    let bestScore = 0;
    for (const [tid, officialName] of tsvMap.entries()) {
      const score = scoreSwitchTitleMatch(gameName, officialName);
      if (score >= 0.78 && score > bestScore) {
        bestScore = score;
        bestTid = tid;
      }
    }
    for (const g of games) {
      const score = scoreSwitchTitleMatch(gameName, g.title);
      if (score >= 0.78 && score > bestScore) {
        bestScore = score;
        bestTid = g.titleId.toUpperCase();
      }
    }
    for (const [tid, entry] of Object.entries(artworkDb)) {
      if (!entry.name) continue;
      const score = scoreSwitchTitleMatch(gameName, entry.name);
      if (score >= 0.78 && score > bestScore) {
        bestScore = score;
        bestTid = tid.toUpperCase();
      }
    }
    return bestTid;
  }

  public static async getCoverUrlForTitle(
    titleId: string | null,
    gameName: string
  ): Promise<string | null> {
    return NxArtworkService.resolveCoverForGame({
      titleId,
      title: gameName,
    });
  }
}
