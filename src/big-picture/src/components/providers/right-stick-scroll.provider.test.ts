import test from "node:test";
import assert from "node:assert/strict";
import { applyRightStickCurve } from "../../helpers/right-stick-scroll.js";

test("applyRightStickCurve ignores values inside deadzone", () => {
  assert.equal(applyRightStickCurve(0), 0);
  assert.equal(applyRightStickCurve(0.1), 0);
  assert.equal(applyRightStickCurve(-0.18), 0);
});

test("applyRightStickCurve returns smooth signed quadratic output outside deadzone", () => {
  const posHalf = applyRightStickCurve(0.59, 0.18);
  assert.ok(posHalf > 0.24 && posHalf < 0.26, `expected ~0.25, got ${posHalf}`);

  const negFull = applyRightStickCurve(-1, 0.18);
  assert.equal(negFull, -1);

  const posFull = applyRightStickCurve(1, 0.18);
  assert.equal(posFull, 1);
});
