import test from "node:test";
import assert from "node:assert/strict";
import {
  extractPlayModesFromSteamCategories,
  hasAnyPlayMode,
  hasMultiplayerMode,
  isGameMultiplayer,
} from "./game-play-modes.js";

test("extractPlayModesFromSteamCategories detects singleplayer and coop modes", () => {
  const categories = [
    { id: 2, description: "Single-player" },
    { id: 1, description: "Multi-player" },
    { id: 38, description: "Online Co-op" },
    { id: 39, description: "Shared/Split Screen Co-op" },
  ];

  const modes = extractPlayModesFromSteamCategories(categories);
  assert.equal(modes.singlePlayer, true);
  assert.equal(modes.multiPlayer, true);
  assert.equal(modes.onlineCoop, true);
  assert.equal(modes.offlineCoop, true);
  assert.equal(modes.pvpOnline, false);
  assert.equal(hasAnyPlayMode(modes), true);
});

test("extractPlayModesFromSteamCategories returns all false for empty categories", () => {
  const modes = extractPlayModesFromSteamCategories([]);
  assert.equal(hasAnyPlayMode(modes), false);
  assert.equal(hasMultiplayerMode(modes), false);
  assert.equal(modes.singlePlayer, false);
});

test("isGameMultiplayer correctly identifies multiplayer games and rejects singleplayer-only", () => {
  assert.equal(
    isGameMultiplayer({ categories: [{ id: 2, description: "Single-player" }] }),
    false
  );
  assert.equal(
    isGameMultiplayer({ categories: [{ id: 1, description: "Multi-player" }] }),
    true
  );
  assert.equal(
    isGameMultiplayer({ categories: [{ id: 38, description: "Online Co-op" }] }),
    true
  );
  assert.equal(
    isGameMultiplayer({
      categories: [{ id: 2, description: "Single-player" }],
      genres: [{ id: "29", name: "Massively Multiplayer" }],
    }),
    true
  );
  assert.equal(
    isGameMultiplayer(null, { genres: ["Co-op", "Action"] }),
    true
  );
  assert.equal(
    isGameMultiplayer(null, { genres: ["Singleplayer", "RPG"] }),
    false
  );
});
