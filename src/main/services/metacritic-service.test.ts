import assert from "node:assert/strict";
import test from "node:test";
import { MetacriticService } from "./metacritic-service.js";

test("MetacriticService cleans and normalizes game titles", () => {
  assert.equal(
    MetacriticService.cleanTitleForSearch(
      "The Witcher 3: Wild Hunt - Complete Edition"
    ),
    "The Witcher 3: Wild Hunt"
  );
  assert.equal(
    MetacriticService.cleanTitleForSearch("Cyberpunk 2077™ (GOG)"),
    "Cyberpunk 2077"
  );
  assert.equal(
    MetacriticService.slugifyTitle("Baldur's Gate 3"),
    "baldurs-gate-3"
  );
});

test("MetacriticService picks best match by title and release year", () => {
  const items = [
    {
      id: 1,
      type: "game-title",
      title: "Elden Ring: Tarnished Edition",
      slug: "elden-ring-tarnished-edition",
      premiereYear: 2026,
      mustPlay: true,
      criticScoreSummary: { score: 90 },
    },
    {
      id: 2,
      type: "game-title",
      title: "Elden Ring",
      slug: "elden-ring",
      premiereYear: 2022,
      mustPlay: true,
      criticScoreSummary: { score: 96 },
    },
  ];

  const matched = MetacriticService.pickBestMatch(items, "Elden Ring", 2022);
  assert.ok(matched);
  assert.equal(matched.score, 96);
  assert.equal(matched.url, "https://www.metacritic.com/game/elden-ring/");
  assert.equal(matched.mustPlay, true);
});

test("MetacriticService ignores items without valid positive score", () => {
  const items = [
    {
      id: 1,
      type: "game-title",
      title: "Unreleased Game",
      slug: "unreleased-game",
      criticScoreSummary: { score: null },
    },
  ];
  assert.equal(
    MetacriticService.pickBestMatch(items, "Unreleased Game"),
    null
  );
});
