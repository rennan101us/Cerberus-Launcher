import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createHeadPatEngineState,
  DEFAULT_HEAD_PAT_CONFIG,
  processHeadPatMotion,
} from "./use-cerberus-head-pat.js";

const MASCOT_RECT = {
  left: 0,
  top: 0,
  width: 200,
  height: 220,
};

describe("useCerberusHeadPat motion engine", () => {
  it("ignores pointer movement outside the head zone", () => {
    const engine = createHeadPatEngineState();

    const first = processHeadPatMotion(
      engine,
      { clientX: 100, clientY: 160, rect: MASCOT_RECT, now: 1000 },
      0
    );
    const second = processHeadPatMotion(
      engine,
      { clientX: 140, clientY: 165, rect: MASCOT_RECT, now: 1050 },
      0
    );

    assert.equal(first.inHeadZone, false);
    assert.equal(second.inHeadZone, false);
    assert.equal(second.isHeadPatting, false);
    assert.equal(second.spawnedHeart, null);
  });

  it("activates head pat animation immediately when entering the head zone", () => {
    const engine = createHeadPatEngineState();

    const p1 = processHeadPatMotion(
      engine,
      { clientX: 80, clientY: 40, rect: MASCOT_RECT, now: 1000 },
      0
    );
    assert.equal(p1.inHeadZone, true);
    assert.equal(p1.isHeadPatting, true);
    assert.equal(p1.spawnedHeart, null);
  });

  it("spawns floating SVG hearts after continuous head rubbing and respects max cap", () => {
    const engine = createHeadPatEngineState();
    const fixedRng = () => 0.5;
    let now = 1000;
    let spawnedCount = 0;

    processHeadPatMotion(
      engine,
      { clientX: 60, clientY: 35, rect: MASCOT_RECT, now },
      0,
      DEFAULT_HEAD_PAT_CONFIG,
      fixedRng
    );

    for (let i = 0; i < 12; i += 1) {
      now += 260;
      const clientX = i % 2 === 0 ? 140 : 60;
      const res = processHeadPatMotion(
        engine,
        { clientX, clientY: 38, rect: MASCOT_RECT, now },
        spawnedCount,
        DEFAULT_HEAD_PAT_CONFIG,
        fixedRng
      );
      if (res.spawnedHeart) {
        spawnedCount += 1;
        assert.ok(res.spawnedHeart.size >= 12 && res.spawnedHeart.size <= 20);
        assert.ok(res.spawnedHeart.xPercent >= 14 && res.spawnedHeart.xPercent <= 86);
      }
    }

    assert.ok(spawnedCount > 0, "should spawn at least one heart");
    assert.ok(
      spawnedCount <= DEFAULT_HEAD_PAT_CONFIG.maxActiveHearts,
      "should never exceed maxActiveHearts"
    );

    now += 300;
    const capped = processHeadPatMotion(
      engine,
      { clientX: 140, clientY: 38, rect: MASCOT_RECT, now },
      DEFAULT_HEAD_PAT_CONFIG.maxActiveHearts,
      DEFAULT_HEAD_PAT_CONFIG,
      fixedRng
    );
    assert.equal(capped.spawnedHeart, null);
  });
});
