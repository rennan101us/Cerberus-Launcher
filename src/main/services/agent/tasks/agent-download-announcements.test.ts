import assert from "node:assert/strict";
import { test } from "node:test";
import { createDownloadMilestones } from "./agent-download-announcements.js";
import { parseAgentCancellation } from "./agent-cancel-intent.js";

test("reports milestones and rounded ETA in minutes, without repeated or regressing updates", () => {
  const state = createDownloadMilestones();
  assert.equal(state.progress("attempt", 0.09, 99_000, 0), undefined);
  assert.deepEqual(state.progress("attempt", 0.1, 65_000, 0), { percent: 10, etaMinutes: 2 });
  assert.equal(state.progress("attempt", 0.21, 50_000, 4_000), undefined);
  assert.deepEqual(state.progress("attempt", 0.41, 50_000, 12_000), { percent: 40, etaMinutes: 1 });
  assert.equal(state.progress("attempt", 0.38, 50_000, 24_000), undefined);
  assert.deepEqual(state.progress("different download", 0.5, -1, 24_000), { percent: 50, etaMinutes: undefined });
});

test("only persisted completion produces a completion announcement", () => {
  const state = createDownloadMilestones();
  assert.equal(state.progress("attempt", 1, 0), undefined);
  assert.equal(state.complete("attempt"), true);
  assert.equal(state.complete("attempt"), false);
  assert.equal(state.progress("attempt", 0.9, 10), undefined);
});

test("recognizes cancellation only as an explicit command", () => {
  assert.equal(parseAgentCancellation("/cancelar"), "");
  assert.equal(parseAgentCancellation("cancela isso"), "");
  assert.equal(parseAgentCancellation("pare o download de Among Us!"), "Among Us");
  assert.equal(parseAgentCancellation("como cancelar uma ação?"), null);
});
