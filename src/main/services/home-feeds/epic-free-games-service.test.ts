import assert from "node:assert/strict";
import test from "node:test";
import { EpicFreeGamesService } from "./epic-free-games-service.js";

test("EpicFreeGamesService extracts slug correctly", () => {
  const elementWithMapping = {
    id: "test-id-1",
    title: "Test Game 1",
    catalogNs: {
      mappings: [{ pageSlug: "test-game-1-slug" }],
    },
  };
  assert.equal(
    EpicFreeGamesService.extractSlug(elementWithMapping),
    "test-game-1-slug"
  );

  const elementWithProductSlug = {
    id: "test-id-2",
    title: "Test Game 2",
    productSlug: "test-game-2-slug",
  };
  assert.equal(
    EpicFreeGamesService.extractSlug(elementWithProductSlug),
    "test-game-2-slug"
  );
});

test("EpicFreeGamesService maps free active game correctly", () => {
  const element = {
    id: "free-game-1",
    title: "Awesome Free Game",
    description: "Great adventure",
    productSlug: "awesome-free-game",
    keyImages: [
      { type: "OfferImageTall", url: "https://example.com/tall.jpg" },
      { type: "OfferImageWide", url: "https://example.com/wide.jpg" },
    ],
    price: {
      totalPrice: {
        discountPrice: 0,
        originalPrice: 4000,
        fmtPrice: { originalPrice: "R$ 40,00", discountPrice: "0" },
      },
    },
    promotions: {
      promotionalOffers: [
        {
          promotionalOffers: [
            {
              startDate: "2026-11-20T00:00:00Z",
              endDate: "2026-11-27T00:00:00Z",
              discountSetting: { discountPercentage: 0 },
            },
          ],
        },
      ],
    },
  };

  const mapped = EpicFreeGamesService.mapElementToEpicFreeGame(element);
  assert.ok(mapped);
  assert.equal(mapped.title, "Awesome Free Game");
  assert.equal(mapped.shop, "epic");
  assert.equal(mapped.isFreeNow, true);
  assert.equal(mapped.isUpcoming, false);
  assert.equal(
    mapped.storeUrl,
    "https://store.epicgames.com/pt-BR/p/awesome-free-game"
  );
  assert.equal(mapped.coverImageUrl, "https://example.com/tall.jpg");
  assert.equal(mapped.originalPriceFormatted, "R$ 40,00");
});

test("EpicFreeGamesService rejects games with no promotions", () => {
  const element = {
    id: "regular-game",
    title: "Regular Paid Game",
  };
  const mapped = EpicFreeGamesService.mapElementToEpicFreeGame(element);
  assert.equal(mapped, null);
});

test("EpicFreeGamesService builds SSO exchange URL and detects login navigation", () => {
  const storeUrl = "https://store.epicgames.com/pt-BR/p/awesome-free-game";
  const ssoUrl = EpicFreeGamesService.buildExchangeSsoUrl(
    storeUrl,
    "exch_code_123"
  );
  assert.equal(
    ssoUrl,
    "https://www.epicgames.com/id/exchange?exchangeCode=exch_code_123&redirectUrl=https%3A%2F%2Fstore.epicgames.com%2Fpt-BR%2Fp%2Fawesome-free-game"
  );
  assert.equal(
    EpicFreeGamesService.buildExchangeSsoUrl(storeUrl, "   "),
    storeUrl
  );

  assert.equal(
    EpicFreeGamesService.isEpicLoginNavigation(
      "https://www.epicgames.com/id/login?redirectUrl=https%3A%2F%2Fstore.epicgames.com"
    ),
    true
  );
  assert.equal(EpicFreeGamesService.isEpicLoginNavigation(storeUrl), false);
});
