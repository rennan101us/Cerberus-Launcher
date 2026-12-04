import axios from "axios";
import type { SteamMetacritic } from "@types";

const METACRITIC_API_KEY = "1MOZgmNFxvmljaQR1X9KAij9Mo4xAY3u";
const METACRITIC_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

interface MetacriticFinderItem {
  id?: number;
  type?: string;
  title?: string;
  slug?: string;
  premiereYear?: number | null;
  releaseDate?: string | null;
  mustPlay?: boolean | null;
  criticScoreSummary?: {
    url?: string | null;
    score?: number | null;
  } | null;
}

export class MetacriticServiceImpl {
  private readonly cache = new Map<
    string,
    { data: SteamMetacritic | null; timestamp: number }
  >();
  private readonly CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

  public cleanTitleForSearch(rawTitle: string): string {
    return rawTitle
      .replace(/[™®©]/g, "")
      .replace(/\s*\((?:macOS|Switch|Windows|PC|GOG|Epic|Steam)[^)]*\)/gi, "")
      .replace(
        /\s*[-–:]\s*(?:Game of the Year|GOTY|Definitive|Complete|Ultimate|Deluxe|Standard|Enhanced|Director's Cut|Anniversary|Remastered|Special)\s+Edition$/i,
        ""
      )
      .replace(/\s+/g, " ")
      .trim();
  }

  public normalizeForComparison(text: string): string {
    return text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "");
  }

  public slugifyTitle(title: string): string {
    return this.cleanTitleForSearch(title)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  public pickBestMatch(
    items: MetacriticFinderItem[],
    queryTitle: string,
    releaseYear?: number | null
  ): SteamMetacritic | null {
    const gameItems = items.filter(
      (item) =>
        item?.type === "game-title" &&
        typeof item?.criticScoreSummary?.score === "number" &&
        item.criticScoreSummary.score > 0
    );

    if (gameItems.length === 0) return null;

    const targetNorm = this.normalizeForComparison(queryTitle);
    const cleanTargetNorm = this.normalizeForComparison(
      this.cleanTitleForSearch(queryTitle)
    );

    let bestItem: MetacriticFinderItem | null = null;
    let bestRank = -Infinity;

    for (const item of gameItems) {
      const itemTitle = item.title || "";
      const itemNorm = this.normalizeForComparison(itemTitle);
      if (!itemNorm) continue;

      let rank = 0;
      if (itemNorm === targetNorm) {
        rank += 100;
      } else if (itemNorm === cleanTargetNorm) {
        rank += 90;
      } else if (
        itemNorm.startsWith(cleanTargetNorm) ||
        cleanTargetNorm.startsWith(itemNorm)
      ) {
        const lengthDiff = Math.abs(itemNorm.length - cleanTargetNorm.length);
        rank += Math.max(20, 75 - lengthDiff * 2);
      } else if (
        itemNorm.includes(cleanTargetNorm) ||
        cleanTargetNorm.includes(itemNorm)
      ) {
        rank += 35;
      } else {
        continue;
      }

      if (releaseYear && item.premiereYear) {
        const yearDiff = Math.abs(releaseYear - item.premiereYear);
        if (yearDiff === 0) rank += 25;
        else if (yearDiff === 1) rank += 12;
        else if (yearDiff > 3) rank -= 15;
      }

      if (rank > bestRank) {
        bestRank = rank;
        bestItem = item;
      }
    }

    if (!bestItem || bestRank < 30) return null;

    const score = Math.round(Number(bestItem.criticScoreSummary?.score));
    if (!Number.isFinite(score) || score <= 0 || score > 100) return null;

    const slug = bestItem.slug || this.slugifyTitle(bestItem.title || queryTitle);
    const url = `https://www.metacritic.com/game/${slug}/`;

    return {
      score,
      url,
      mustPlay: Boolean(bestItem.mustPlay),
    };
  }

  private extractReleaseYear(releaseDate?: string | null): number | null {
    if (!releaseDate) return null;
    const match = releaseDate.match(/\b(19\d{2}|20\d{2})\b/);
    return match ? Number(match[1]) : null;
  }

  private async fetchFromAutosuggest(
    searchQuery: string,
    originalTitle: string,
    releaseYear: number | null
  ): Promise<SteamMetacritic | null> {
    const endpoint = `https://backend.metacritic.com/finder/metacritic/autosuggest/${encodeURIComponent(
      searchQuery
    )}?apiKey=${METACRITIC_API_KEY}`;

    const response = await axios.get(endpoint, {
      timeout: 7000,
      headers: {
        "User-Agent": METACRITIC_USER_AGENT,
        Origin: "https://www.metacritic.com",
        Referer: "https://www.metacritic.com/",
        Accept: "application/json",
      },
    });

    const items: MetacriticFinderItem[] =
      response.data?.data?.items && Array.isArray(response.data.data.items)
        ? response.data.data.items
        : [];

    return this.pickBestMatch(items, originalTitle, releaseYear);
  }

  private async fetchFromGamePageHtml(
    title: string
  ): Promise<SteamMetacritic | null> {
    const slug = this.slugifyTitle(title);
    if (!slug) return null;
    const pageUrl = `https://www.metacritic.com/game/${slug}/`;

    const response = await axios.get<string>(pageUrl, {
      timeout: 7000,
      responseType: "text",
      headers: {
        "User-Agent": METACRITIC_USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
      },
    });

    const html = typeof response.data === "string" ? response.data : "";
    const match = html.match(/"ratingValue"\s*:\s*"?(\d{1,3})"?/);
    if (!match?.[1]) return null;

    const score = Number(match[1]);
    if (!Number.isFinite(score) || score <= 0 || score > 100) return null;

    return {
      score,
      url: pageUrl,
      mustPlay: html.includes('"mustPlay":true'),
    };
  }

  public async getScore(
    gameTitle: string,
    releaseDate?: string | null
  ): Promise<SteamMetacritic | null> {
    const trimmed = gameTitle?.trim();
    if (!trimmed) return null;

    const releaseYear = this.extractReleaseYear(releaseDate);
    const cacheKey = `${this.normalizeForComparison(trimmed)}:${releaseYear ?? ""}`;
    const now = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && now - cached.timestamp < this.CACHE_TTL_MS) {
      return cached.data;
    }

    const cleanQuery = this.cleanTitleForSearch(trimmed);
    let result: SteamMetacritic | null = null;

    try {
      result = await this.fetchFromAutosuggest(
        cleanQuery,
        trimmed,
        releaseYear
      );
    } catch {
      // fallback below
    }

    if (!result && cleanQuery.toLowerCase() !== trimmed.toLowerCase()) {
      try {
        result = await this.fetchFromAutosuggest(trimmed, trimmed, releaseYear);
      } catch {
        // fallback below
      }
    }

    if (!result) {
      try {
        result = await this.fetchFromGamePageHtml(cleanQuery);
      } catch {
        result = null;
      }
    }

    this.cache.set(cacheKey, { data: result, timestamp: now });
    return result;
  }
}

export const MetacriticService = new MetacriticServiceImpl();
