import assert from "node:assert/strict";
import test from "node:test";
import { CerberusCatalogApi } from "./cerberus-catalog-api.js";

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("Layer 1 cache hit avoids all network calls on repeated search", async () => {
  const calls: string[] = [];
  const api = new CerberusCatalogApi({
    workerBaseUrl: "https://catalog.cerberus.workers.dev",
    fetchImpl: async (input) => {
      calls.push(String(input));
      return mockJsonResponse({
        items: [
          {
            objectId: "1245620",
            shop: "steam",
            title: "ELDEN RING",
            coverUrl: "https://cdn.example/cover.jpg",
            iconUrl: null,
          },
        ],
      });
    },
  });

  const first = await api.searchSteam("Elden Ring");
  const second = await api.searchSteam("  elden ring  ");

  assert.equal(first.length, 1);
  assert.equal(second[0].objectId, "1245620");
  assert.equal(calls.length, 1);
  assert.match(calls[0], /catalog\.cerberus\.workers\.dev\/v1\/search/);
});

test("Worker 429 opens circuit breaker and falls back directly to Steam API", async () => {
  const calls: string[] = [];
  let currentTime = 1_000_000;

  const api = new CerberusCatalogApi({
    workerBaseUrl: "https://catalog.cerberus.workers.dev",
    circuitBreakerCooldownMs: 60_000,
    now: () => currentTime,
    fetchImpl: async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("catalog.cerberus.workers.dev")) {
        return mockJsonResponse({ error: "Rate limited" }, 429);
      }
      return mockJsonResponse({
        items: [{ id: 1091500, name: "Cyberpunk 2077", tiny_image: null }],
      });
    },
  });

  const result = await api.searchSteam("Cyberpunk");
  assert.equal(result.length, 1);
  assert.equal(result[0].objectId, "1091500");
  assert.equal(api.isCircuitOpen(), true);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /store\.steampowered\.com\/api\/storesearch/);

  // Next distinct query skips worker while circuit is open
  await api.searchSteam("Hades");
  assert.equal(calls.length, 3);
  assert.match(calls[2], /store\.steampowered\.com\/api\/storesearch/);

  // After cooldown expires, circuit closes again
  currentTime += 61_000;
  assert.equal(api.isCircuitOpen(), false);
});

test("Without workerBaseUrl configured, uses direct Steam fallback for assets and details", async () => {
  const api = new CerberusCatalogApi({
    workerBaseUrl: "",
    fetchImpl: async () =>
      mockJsonResponse({
        "1245620": {
          success: true,
          data: {
            name: "ELDEN RING",
            short_description: "Action RPG",
            header_image: "https://steam/header.jpg",
            developers: ["FromSoftware"],
            publishers: ["Bandai Namco"],
          },
        },
      }),
  });

  const details = await api.getSteamDetails("1245620");
  assert.equal(details?.title, "ELDEN RING");
  assert.deepEqual(details?.developers, ["FromSoftware"]);

  const assets = await api.getSteamAssets("1245620");
  assert.match(assets.coverImageUrl ?? "", /steamstatic\.com\/.*1245620/);
});
