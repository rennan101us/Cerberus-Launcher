import assert from "node:assert/strict";
import test from "node:test";
import { tabAfterClose } from "./tab-after-close.js";

const geForce = { id: "geforce", isCloudGame: true };
const xbox = { id: "xbox", isCloudGame: true };
const regular = { id: "regular" };

test("closing the last cloud game returns to Cerberus with ordinary tabs still open", () => {
  assert.equal(tabAfterClose(geForce.id, geForce, [regular]), null);
  assert.equal(tabAfterClose(regular.id, geForce, [regular]), null);
});

test("closing the active cloud game prefers another cloud game", () => {
  assert.equal(tabAfterClose(geForce.id, geForce, [xbox, regular]), xbox.id);
  assert.equal(tabAfterClose(regular.id, geForce, [xbox, regular]), regular.id);
});

test("closing ordinary tabs preserves normal selection", () => {
  assert.equal(tabAfterClose(geForce.id, regular, [geForce]), geForce.id);
  assert.equal(tabAfterClose(regular.id, regular, [geForce, xbox]), xbox.id);
  assert.equal(tabAfterClose(regular.id, regular, []), null);
});
