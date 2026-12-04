import axios from "axios";
import type { HeroGame, SteamHeroFeedCategory } from "@types";

const STEAM_API = "https://api.steampowered.com";
const STEAM_ASSETS = "https://shared.fastly.steamstatic.com/store_item_assets/";
const REQUEST_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 15 * 60_000;

interface SteamRank {
  appid: number;
  rank: number;
  last_week_rank?: number;
}

interface SteamStoreItem {
  appid: number;
  type: number;
  success: number;
  name: string;
  assets?: {
    asset_url_format?: string;
    library_hero?: string;
    header?: string;
  };
}

function rankCandidates(ranks: SteamRank[], category: SteamHeroFeedCategory) {
  const valid = ranks.filter(
    (row) =>
      Number.isSafeInteger(row?.appid) &&
      row.appid > 0 &&
      Number.isSafeInteger(row.rank) &&
      row.rank > 0
  );

  if (category === "trending") {
    return valid
      .flatMap((row) => {
        const previousRank = row.last_week_rank ?? 0;
        return Number.isSafeInteger(previousRank) && previousRank > row.rank
          ? [{ ...row, gain: previousRank - row.rank }]
          : [];
      })
      .sort((a, b) => b.gain - a.gain || a.rank - b.rank);
  }

  return valid.sort((a, b) => a.rank - b.rank);
}

function artworkUrl(format: string | undefined, filename: string | undefined) {
  return format?.includes("${FILENAME}") && filename
    ? STEAM_ASSETS + format.replace("${FILENAME}", filename)
    : null;
}

export class SteamHeroFeeds {
  private readonly cache = new Map<
    SteamHeroFeedCategory,
    { data: HeroGame[]; fetchedAt: number }
  >();
  private readonly inFlight = new Map<
    SteamHeroFeedCategory,
    Promise<HeroGame[]>
  >();

  constructor(
    private readonly http = axios.create({ timeout: REQUEST_TIMEOUT_MS }),
    private readonly now = Date.now
  ) {}

  getFeed(category: SteamHeroFeedCategory): Promise<HeroGame[]> {
    const cached = this.cache.get(category);
    if (cached && this.now() - cached.fetchedAt < CACHE_TTL_MS) {
      return Promise.resolve(cached.data);
    }

    const pending = this.inFlight.get(category);
    if (pending) return pending;

    const request = this.fetchFeed(category)
      .then((data) => {
        if (!data.length) return cached?.data ?? [];
        this.cache.set(category, { data, fetchedAt: this.now() });
        return data;
      })
      .catch((error: unknown) => {
        if (cached) return cached.data;
        throw error;
      })
      .finally(() => this.inFlight.delete(category));

    this.inFlight.set(category, request);
    return request;
  }

  private async fetchFeed(
    category: SteamHeroFeedCategory
  ): Promise<HeroGame[]> {
    const method =
      category === "most_played"
        ? "GetGamesByConcurrentPlayers"
        : "GetMostPlayedGames";
    const charts = await this.http.get<{ response?: { ranks?: SteamRank[] } }>(
      `${STEAM_API}/ISteamChartsService/${method}/v1/`
    );

    const ranks = charts.data?.response?.ranks;
    if (!Array.isArray(ranks)) return [];

    const appIds = [
      ...new Set(rankCandidates(ranks, category).map((row) => row.appid)),
    ].slice(0, 20);
    if (!appIds.length) return [];

    const store = await this.http.get<{
      response?: { store_items?: SteamStoreItem[] };
    }>(`${STEAM_API}/IStoreBrowseService/GetItems/v1/`, {
      params: {
        input_json: JSON.stringify({
          ids: appIds.map((appid) => ({ appid })),
          context: { language: "brazilian", country_code: "BR" },
          data_request: { include_assets: true },
        }),
      },
    });

    const items = store.data?.response?.store_items;
    if (!Array.isArray(items)) return [];

    const games = new Map<number, HeroGame>();
    for (const item of items) {
      if (item?.success !== 1 || item.type !== 0 || !item.name?.trim())
        continue;
      const format = item.assets?.asset_url_format;
      const header = artworkUrl(format, item.assets?.header);
      games.set(item.appid, {
        shop: "steam",
        objectId: String(item.appid),
        title: item.name,
        libraryHeroImageUrl: artworkUrl(format, item.assets?.library_hero),
        libraryImageUrl: header,
        coverImageUrl: null,
      });
    }

    return appIds.flatMap((id) => games.get(id) ?? []);
  }
}

export const SteamHeroFeedService = new SteamHeroFeeds();
