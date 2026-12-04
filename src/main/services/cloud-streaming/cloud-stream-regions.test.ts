import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore Node ESM test runner requires explicit extension
import {
  CLOUD_SERVER_REGIONS,
  resolveAutomaticServerRegion,
} from "./cloud-stream-regions.ts";

test("Cloud server regions catalog", () => {
  assert.ok(CLOUD_SERVER_REGIONS.auto, "auto exists");
  assert.ok(CLOUD_SERVER_REGIONS.brazilsouth, "brazilsouth exists");
  assert.ok(CLOUD_SERVER_REGIONS.eastus, "eastus exists");
  assert.ok(CLOUD_SERVER_REGIONS.southcentralus, "southcentralus exists");
  assert.ok(CLOUD_SERVER_REGIONS.westus, "westus exists");
  assert.ok(CLOUD_SERVER_REGIONS.westeurope, "westeurope exists");
  assert.ok(CLOUD_SERVER_REGIONS.northeurope, "northeurope exists");
  assert.ok(CLOUD_SERVER_REGIONS.japaneast, "japaneast exists");
  assert.ok(CLOUD_SERVER_REGIONS.australiaeast, "australiaeast exists");
});

test("Automatic server region routing", () => {
  // 1. Off-peak weekday (e.g. Wednesday 10:00 AM)
  const offPeakDate = new Date("2026-11-25T10:00:00");
  const offPeak = resolveAutomaticServerRegion("Starfield", offPeakDate);
  assert.equal(offPeak.effectiveRegion, "brazilsouth");
  assert.match(offPeak.reason, /fora do horário de pico/i);

  // 2. Peak weekday (e.g. Wednesday 20:00 / 8 PM) - Story / RPG Game -> Routes to East US to bypass queue
  const peakDate = new Date("2026-11-25T20:00:00");
  const peakStory = resolveAutomaticServerRegion("Starfield", peakDate);
  assert.equal(peakStory.effectiveRegion, "eastus");
  assert.match(peakStory.reason, /horário de pico detectado/i);

  // 3. Peak weekday (Wednesday 20:00) - Competitive FPS Game -> Keeps Brazil for latency
  const peakCompetitive = resolveAutomaticServerRegion("Halo Infinite", peakDate);
  assert.equal(peakCompetitive.effectiveRegion, "brazilsouth");
  assert.match(peakCompetitive.reason, /competitivo/i);

  // 4. Weekend afternoon (Saturday 16:00) - Story Game -> Routes to East US
  const weekendPeakDate = new Date("2026-11-28T16:00:00");
  const weekendStory = resolveAutomaticServerRegion("Forza Horizon 5", weekendPeakDate);
  assert.equal(weekendStory.effectiveRegion, "eastus");
});
