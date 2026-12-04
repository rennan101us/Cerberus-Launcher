import assert from "node:assert/strict";
import test from "node:test";
import type { HeroGame } from "@types";
import { mergeHeroFeeds } from "./hero-feeds.js";

const game = (
  objectId: string,
  shop: HeroGame["shop"] = "steam",
  artwork: string | null = null
): HeroGame => ({
  shop,
  objectId,
  title: `Game ${objectId}`,
  libraryHeroImageUrl: artwork,
  libraryImageUrl: null,
  coverImageUrl: null,
});

test("interleaves sources, deduplicates Steam games and prefers Steam artwork", () => {
  const slides = mergeHeroFeeds({
    skidrow: [game("1", "steam", "skidrow.jpg"), game("skidrow-only", "custom")],
    most_played: [game("2"), game("1", "steam", "steam.jpg")],
    trending: [game("3"), game("2")],
  });

  assert.deepEqual(slides.map(({ key, source }) => [key, source]), [
    ["steam:1", "skidrow"],
    ["steam:2", "most_played"],
    ["steam:3", "trending"],
    ["custom:skidrow-only", "skidrow"],
  ]);
  assert.deepEqual(slides[0].images, ["steam.jpg", "skidrow.jpg"]);
  assert.deepEqual(slides[3].images, []);
});

test("each source supplies slides independently and Steam categories are bounded", () => {
  const games = Array.from({ length: 7 }, (_, index) => game(String(index + 1)));

  assert.equal(mergeHeroFeeds({ skidrow: games }).length, 7);
  assert.equal(mergeHeroFeeds({ skidrow: [], most_played: games }).length, 5);
  assert.equal(mergeHeroFeeds({ most_played: [], trending: games }).length, 5);
  assert.deepEqual(mergeHeroFeeds({ skidrow: [], most_played: [], trending: [] }), []);
});
