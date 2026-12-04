import assert from "node:assert/strict";
import test from "node:test";
import {
  computeMiniPlayerPlacement,
  MINI_EDGE_MARGIN,
} from "./mini-player-geometry.js";

const WA = { x: 0, y: 0, width: 1920, height: 1080 };

test("snaps to right edge and places Cerberus on right with panels aligned left", () => {
  const res = computeMiniPlayerPlacement(
    { x: 1920 - 560 - 20, y: 700, width: 560, height: 360 },
    WA,
    560,
    360
  );
  assert.equal(res.snappedEdge.right, true);
  assert.equal(res.x, 1920 - 560 - MINI_EDGE_MARGIN);
  assert.equal(res.cerberusSide, "right");
  assert.equal(res.panelAlign, "left");
  assert.equal(res.openDown, false);
});

test("recovers off-screen coordinates and flips panels downward near top edge", () => {
  const res = computeMiniPlayerPlacement(
    { x: -500, y: -500, width: 560, height: 360 },
    WA,
    560,
    360
  );
  assert.equal(res.x, MINI_EDGE_MARGIN);
  assert.equal(res.snappedEdge.left, true);
  assert.equal(res.snappedEdge.top, true);
  assert.equal(res.openDown, true);
  assert.equal(res.cerberusSide, "left");
  assert.equal(res.panelAlign, "right");
  assert.equal(res.y, MINI_EDGE_MARGIN);
});

test("never overflows the bottom edge of the screen", () => {
  const res = computeMiniPlayerPlacement(
    { x: 400, y: 980, width: 560, height: 360 },
    WA,
    560,
    360
  );
  assert.equal(res.snappedEdge.bottom, true);
  assert.equal(res.y, WA.height - 360 - MINI_EDGE_MARGIN);
  assert.ok(res.y + 360 <= WA.height - MINI_EDGE_MARGIN);
});
