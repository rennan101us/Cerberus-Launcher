import test from "node:test";
import assert from "node:assert/strict";
import {
  applyGamepadRemap,
  countPhysicalUsage,
  mapGamepadIndexToPhysical,
  normalizeLogicalBindings,
  setLogicalBinding,
  swapFaceLogicalBindings,
  syncLegacyGamepadBindings,
} from "./gamepad-remap.js";

test("applyGamepadRemap swaps two bound buttons cleanly without duplicates", () => {
  const initial = {
    buttonA: "B" as const,
    buttonB: "A" as const,
    leftTrigger: "ZL" as const,
  };

  const result = applyGamepadRemap(initial, "buttonB", "B");
  assert.equal(result.buttonB, "B");
  assert.equal(result.buttonA, "A");
  assert.equal(result.leftTrigger, "ZL");
});

test("setLogicalBinding allows 1 physical button bound to multiple logical targets (1-to-N)", () => {
  let logical = normalizeLogicalBindings({
    gamepadBindings: { buttonA: "A", rightTrigger: "ZR" },
  });

  // Bind buttonA to ZR as well — A must remain bound to buttonA!
  logical = setLogicalBinding(logical, "ZR", "buttonA", "replace");
  assert.deepEqual(logical.A, ["buttonA"]);
  assert.deepEqual(logical.ZR, ["buttonA"]);

  const usage = countPhysicalUsage(logical);
  assert.equal(usage.buttonA, 2);
});

test("setLogicalBinding supports N-to-1 append, remove, and clear (None)", () => {
  let logical = setLogicalBinding({}, "A", "buttonA", "replace");
  logical = setLogicalBinding(logical, "A", "paddle1", "append");
  assert.deepEqual(logical.A, ["buttonA", "paddle1"]);

  logical = setLogicalBinding(logical, "A", "buttonA", "remove");
  assert.deepEqual(logical.A, ["paddle1"]);

  logical = setLogicalBinding(logical, "A", null, "clear");
  assert.deepEqual(logical.A, []);
});

test("syncLegacyGamepadBindings and swapFaceLogicalBindings preserve mappings", () => {
  const logical = normalizeLogicalBindings({
    gamepadBindings: {
      buttonA: "B",
      buttonB: "A",
      buttonX: "Y",
      buttonY: "X",
    },
  });
  const swapped = swapFaceLogicalBindings(logical);
  assert.deepEqual(swapped.A, ["buttonA"]);
  assert.deepEqual(swapped.B, ["buttonB"]);

  const legacy = syncLegacyGamepadBindings(swapped);
  assert.equal(legacy.buttonA, "A");
  assert.equal(legacy.buttonB, "B");
});

test("mapGamepadIndexToPhysical covers Guide, Share, Paddles, and arbitrary extra indices", () => {
  assert.equal(mapGamepadIndexToPhysical(16), "buttonGuide");
  assert.equal(mapGamepadIndexToPhysical(17), "buttonShare");
  assert.equal(mapGamepadIndexToPhysical(18), "paddle1");
  assert.equal(mapGamepadIndexToPhysical(25), "extraButton_25");
});
