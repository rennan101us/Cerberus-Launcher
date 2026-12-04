import assert from "node:assert/strict";
import test from "node:test";
import axios from "axios";
import { SteamHeroFeeds } from "./steam-hero-feed-service.js";

const ranks = [
  { appid: 1, rank: 3, last_week_rank: 5 },
  { appid: 2, rank: 1, last_week_rank: 1 },
  { appid: 3, rank: 2, last_week_rank: 12 },
  { appid: 2, rank: 5, last_week_rank: 0 },
  { appid: 4, rank: 4, last_week_rank: 14 },
  { appid: 5, rank: 6, last_week_rank: 0 },
  { appid: 6, rank: 7, last_week_rank: 7 },
];

const storeItems = [5, 1, 4, 3, 2].map((appid) => ({
  appid,
  type: appid === 5 ? 6 : 0,
  success: 1,
  name: `Game ${appid}`,
  assets: {
    asset_url_format: `steam/apps/${appid}/${"${FILENAME}"}?t=123`,
    library_hero: "hash/library_hero.jpg",
    header: "header.jpg",
  },
}));

function stubSteam() {
  const requests: string[] = [];
  const failures = new Set<string>();
  const empty = new Set<string>();
  let now = 0;

  const http = axios.create({
    adapter: async (config) => {
      const method = config.url!.split("/").at(-3)!;
      requests.push(method);
      if (failures.has(method)) throw new Error("Network unavailable");

      const response =
        method === "GetItems"
          ? { store_items: storeItems }
          : { ranks: empty.has(method) ? [] : ranks };
      return {
        data: { response },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    },
  });

  return {
    service: new SteamHeroFeeds(http, () => now),
    requests,
    failures,
    empty,
    expire: () => {
      now += 15 * 60_000;
    },
  };
}

test("most played uses concurrent ranks and resolves unique games in rank order", async () => {
  const { service, requests } = stubSteam();
  const games = await service.getFeed("most_played");
  assert.deepEqual(
    games.map((game) => game.objectId),
    ["2", "3", "1", "4"]
  );
  assert.equal(
    games[0].libraryHeroImageUrl,
    "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2/hash/library_hero.jpg?t=123"
  );
  assert.match(games[0].libraryImageUrl ?? "", /\/2\/header\.jpg\?t=123$/);
  assert.deepEqual(requests, ["GetGamesByConcurrentPlayers", "GetItems"]);
});

test("trending ranks positive weekly gains and breaks ties by current rank", async () => {
  const { service, requests } = stubSteam();
  const games = await service.getFeed("trending");
  assert.deepEqual(
    games.map((game) => game.objectId),
    ["3", "4", "1"]
  );
  assert.deepEqual(requests, ["GetMostPlayedGames", "GetItems"]);
});

test("shares in-flight loads and retains a feed's valid cache on empty results or failure", async () => {
  const { service, requests, failures, empty, expire } = stubSteam();
  const load = service.getFeed("most_played");
  assert.equal(service.getFeed("most_played"), load);
  const cached = await load;
  assert.deepEqual(await service.getFeed("most_played"), cached);
  assert.equal(requests.length, 2);

  expire();
  empty.add("GetGamesByConcurrentPlayers");
  assert.deepEqual(await service.getFeed("most_played"), cached);
  failures.add("GetGamesByConcurrentPlayers");
  assert.deepEqual(await service.getFeed("most_played"), cached);

  failures.add("GetMostPlayedGames");
  await assert.rejects(service.getFeed("trending"), /Network unavailable/);
  failures.delete("GetMostPlayedGames");
  assert.equal((await service.getFeed("trending")).length, 3);
});
