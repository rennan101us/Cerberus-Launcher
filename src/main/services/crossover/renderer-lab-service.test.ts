import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RendererLabService } from "./renderer-lab-service.ts";

describe("RendererLabService.parseMetalHudMetrics", () => {
  it("parses Apple metal-HUD stderr lines with frame intervals and GPU times", () => {
    const pairs = Array.from({ length: 120 }, () => "10.00,4.50").join(",");
    const log = `2026-11-26 07:56:09.858 Game.exe[24782:4792235] metal-HUD: 120,5.59,329.78,${pairs}`;

    const metrics = RendererLabService.parseMetalHudMetrics(log);
    assert.equal(metrics.sampleCount, 120);
    assert.equal(metrics.avgFps, 100);
    assert.equal(metrics.onePercentLowFps, 100);
    assert.equal(metrics.avgGpuTimeMs, 4.5);
  });

  it("keeps backwards compatibility with generic frame_time=Xms logs", () => {
    const log = "frame_time=16.67ms\nframe_time=16.67ms";
    const metrics = RendererLabService.parseMetalHudMetrics(log);
    assert.equal(metrics.sampleCount, 2);
    assert.ok(metrics.avgFps >= 59.9 && metrics.avgFps <= 60.1);
  });
});
