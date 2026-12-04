import assert from "node:assert/strict";
import test from "node:test";
import {
  CURATED_ONLINE_FIXES,
  findCuratedFix,
} from "./game-fix-catalog.js";

test("findCuratedFix finds fixes by target Steam AppID", () => {
  const lethal = findCuratedFix("1966720", "Random Title");
  assert.ok(lethal);
  assert.equal(lethal?.id, "lethal-company-coop");
  assert.equal(lethal?.donorAppId, 480);
});

test("findCuratedFix finds fixes by fuzzy game title", () => {
  const palworld = findCuratedFix(undefined, "Palworld v0.3.8 Early Access");
  assert.ok(palworld);
  assert.equal(palworld?.id, "palworld-coop");
  assert.equal(palworld?.donorAppId, 480);
});

test("findCuratedFix returns generic Spacewar fallback for unknown titles", () => {
  const fallback = findCuratedFix("99999999", "Some Obscure Indie Game");
  assert.ok(fallback);
  assert.equal(fallback?.id, "spacewar-generic-coop");
  assert.equal(fallback?.donorAppId, 480);
});

test("CURATED_ONLINE_FIXES all target donorAppId 480 (Spacewar)", () => {
  for (const fix of CURATED_ONLINE_FIXES) {
    assert.equal(fix.donorAppId, 480, `Fix ${fix.id} should use Spacewar AppID 480`);
    assert.ok(fix.requiredFiles?.includes("steam_api64.dll"));
  }
});
