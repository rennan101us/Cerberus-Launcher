import type { HeroGame, SteamHeroFeedCategory } from "@types";

export const HERO_FEED_ORDER = ["skidrow", "most_played", "trending"] as const;
export type HeroFeed = (typeof HERO_FEED_ORDER)[number];
export type HeroFeeds = Partial<Record<HeroFeed, HeroGame[]>>;

export interface HeroSlide extends HeroGame {
  key: string;
  source: HeroFeed;
  images: string[];
}

const STEAM_SLIDE_LIMIT = 5;

const gameKey = (game: HeroGame) => `${game.shop}:${game.objectId}`;

function gameImages(game?: HeroGame) {
  return [
    game?.libraryHeroImageUrl,
    game?.libraryImageUrl,
    game?.coverImageUrl,
  ].filter((url): url is string => Boolean(url));
}

export function mergeHeroFeeds(feeds: HeroFeeds): HeroSlide[] {
  const steamArtwork = new Map<string, string[]>();
  const steamFeeds: SteamHeroFeedCategory[] = ["most_played", "trending"];
  for (const source of steamFeeds) {
    for (const game of feeds[source] ?? []) {
      const key = gameKey(game);
      const images = [...(steamArtwork.get(key) ?? []), ...gameImages(game)];
      steamArtwork.set(key, images);
    }
  }

  const queues = HERO_FEED_ORDER.map((source) => ({
    source,
    games: (feeds[source] ?? []).slice(
      0,
      source === "skidrow" ? undefined : STEAM_SLIDE_LIMIT
    ),
  }));
  const slides = new Map<string, HeroSlide>();
  const maxLength = Math.max(...queues.map(({ games }) => games.length));

  for (let index = 0; index < maxLength; index++) {
    for (const { source, games } of queues) {
      const game = games[index];
      if (!game) continue;
      const key = gameKey(game);
      if (slides.has(key)) continue;

      slides.set(key, {
        ...game,
        key,
        source,
        images: [...new Set([...(steamArtwork.get(key) ?? []), ...gameImages(game)])],
      });
    }
  }

  return [...slides.values()];
}
