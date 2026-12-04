import assert from "node:assert/strict";
import { test } from "node:test";
import { getNextEnabledOptionIndex } from "./embedded-desktop-panel-part-1.js";

test("the gamepad picker skips unavailable options and wraps in both directions", () => {
  const options = [
    { value: "auto", label: "Auto", disabled: false },
    { value: "unavailable", label: "Unavailable", disabled: true },
    { value: "custom", label: "Custom", disabled: false },
  ];

  assert.equal(getNextEnabledOptionIndex(options, 0, 1), 2);
  assert.equal(getNextEnabledOptionIndex(options, 2, 1), 0);
  assert.equal(getNextEnabledOptionIndex(options, 0, -1), 2);
  assert.equal(getNextEnabledOptionIndex(options, 2, -1), 0);
  assert.equal(getNextEnabledOptionIndex([options[1]], 0, 1), -1);
});
