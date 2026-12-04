import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decodeChromiumHatSwitch } from "./gamepad-normalizer.js";

describe("decodeChromiumHatSwitch", () => {
  it("rejects neutral/uninitialized 0.0 and out-of-range values", () => {
    assert.deepEqual(decodeChromiumHatSwitch(0), {
      up: false,
      down: false,
      left: false,
      right: false,
    });
    assert.deepEqual(decodeChromiumHatSwitch(3.28571), {
      up: false,
      down: false,
      left: false,
      right: false,
    });
    assert.deepEqual(decodeChromiumHatSwitch(undefined), {
      up: false,
      down: false,
      left: false,
      right: false,
    });
  });

  it("decodes valid Chromium 8-way hat steps accurately", () => {
    assert.deepEqual(decodeChromiumHatSwitch(-1), {
      up: true,
      down: false,
      left: false,
      right: false,
    });
    assert.deepEqual(decodeChromiumHatSwitch(-3 / 7), {
      up: false,
      down: false,
      left: false,
      right: true,
    });
    assert.deepEqual(decodeChromiumHatSwitch(1 / 7), {
      up: false,
      down: true,
      left: false,
      right: false,
    });
    assert.deepEqual(decodeChromiumHatSwitch(5 / 7), {
      up: false,
      down: false,
      left: true,
      right: false,
    });
  });
});
