import assert from "node:assert/strict";
import test from "node:test";
import { buildToolbarRing, getNextToolbarId } from "./browser-toolbar-ring.js";

test("ring starts with tabs and ends with close button", () => {
  const ring = buildToolbarRing(["a", "b"]);
  assert.equal(ring[0], "bp-browser-tab-a");
  assert.equal(ring[ring.length - 1], "bp-browser-close-tab-btn");
});

test("RB from page focuses active tab, LB focuses last item", () => {
  const ring = buildToolbarRing(["a", "b"]);
  assert.equal(getNextToolbarId(ring, null, "b", 1), "bp-browser-tab-b");
  assert.equal(
    getNextToolbarId(ring, null, "b", -1),
    "bp-browser-close-tab-btn"
  );
});

test("ring wraps in both directions", () => {
  const ring = buildToolbarRing(["a"]);
  assert.equal(
    getNextToolbarId(ring, "bp-browser-close-tab-btn", "a", 1),
    "bp-browser-tab-a"
  );
  assert.equal(
    getNextToolbarId(ring, "bp-browser-tab-a", "a", -1),
    "bp-browser-close-tab-btn"
  );
});

test("music is reachable from the cloud toolbar only", () => {
  const musicId = "bp-browser-music-btn";
  const cloudRing = buildToolbarRing(["game"], true);
  assert.equal(
    getNextToolbarId(cloudRing, "bp-browser-home-btn", "game", 1),
    musicId
  );
  assert.equal(buildToolbarRing(["web"]).includes(musicId), false);
});
