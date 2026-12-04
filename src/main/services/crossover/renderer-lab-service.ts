export type LabRenderer = "dxmt" | "d3dmetal" | "dxvk" | "wined3d";

export interface LabRunResult {
  renderer: LabRenderer;
  avgFps: number;
  onePercentLowFps: number | null;
  crashed: boolean;
  blackScreen: boolean;
  thermalState?: "nominal" | "fair" | "serious" | "critical";
  sampleCount: number;
  timestamp: number;
}

export interface ParsedMetalHudMetrics {
  avgFps: number;
  onePercentLowFps: number | null;
  pointOnePercentLowFps: number | null;
  avgGpuTimeMs: number | null;
  sampleCount: number;
}

export class RendererLabService {
  /**
   * Parses Apple's real `metal-HUD:` stderr lines (`MTL_HUD_ENABLED=1 MTL_HUD_LOG_ENABLED=1`):
   *   `... metal-HUD: <frameCount>,<v1>,<v2>,<frameIntervalMs>,<gpuTimeMs>,<frameIntervalMs>,<gpuTimeMs>,...`
   * as well as generic `frame_time=Xms` or `X fps` log formats.
   * Computes average FPS, 1% low FPS, 0.1% low FPS, and average GPU time.
   */
  public static parseMetalHudMetrics(logText: string): ParsedMetalHudMetrics {
    const frameMs: number[] = [];
    const gpuMs: number[] = [];
    const fpsReadings: number[] = [];

    for (const line of logText.split(/\r?\n/)) {
      const metalHudMatch = line.match(/metal-HUD:\s*(.+)$/i);
      if (metalHudMatch) {
        const parts = metalHudMatch[1]
          .split(",")
          .map((p) => Number.parseFloat(p.trim()))
          .filter((n) => Number.isFinite(n));
        // Format: [frameCount, unknown1, unknown2, interval0, gpu0, interval1, gpu1, ...]
        for (let i = 3; i + 1 < parts.length; i += 2) {
          const interval = parts[i];
          const gpu = parts[i + 1];
          if (interval > 0 && interval < 1000) {
            frameMs.push(interval);
            if (gpu >= 0 && gpu < 1000) {
              gpuMs.push(gpu);
            }
          }
        }
        continue;
      }

      const msMatch = line.match(
        /frame(?:_time|time)?[=:\s]+(\d+(?:\.\d+)?)\s*ms/i
      );
      if (msMatch) {
        const val = Number.parseFloat(msMatch[1]);
        if (val > 0 && val < 1000) frameMs.push(val);
        continue;
      }
      const fpsMatch = line.match(/\b(\d+(?:\.\d+)?)\s*fps\b/i);
      if (fpsMatch) {
        const val = Number.parseFloat(fpsMatch[1]);
        if (val > 0 && val < 1000) fpsReadings.push(val);
      }
    }

    if (frameMs.length > 0) {
      const avgMs = frameMs.reduce((a, b) => a + b, 0) / frameMs.length;
      const avgFps = Math.round((1000 / avgMs) * 10) / 10;
      const avgGpuTimeMs =
        gpuMs.length > 0
          ? Math.round(
              (gpuMs.reduce((a, b) => a + b, 0) / gpuMs.length) * 100
            ) / 100
          : null;

      let onePercentLowFps: number | null = null;
      let pointOnePercentLowFps: number | null = null;
      if (frameMs.length >= 100) {
        const sorted = [...frameMs].sort((a, b) => a - b);
        const p99Idx = Math.min(
          sorted.length - 1,
          Math.floor(sorted.length * 0.99)
        );
        onePercentLowFps = Math.round((1000 / sorted[p99Idx]) * 10) / 10;

        if (frameMs.length >= 1000) {
          const p999Idx = Math.min(
            sorted.length - 1,
            Math.floor(sorted.length * 0.999)
          );
          pointOnePercentLowFps =
            Math.round((1000 / sorted[p999Idx]) * 10) / 10;
        }
      }

      return {
        avgFps,
        onePercentLowFps,
        pointOnePercentLowFps,
        avgGpuTimeMs,
        sampleCount: frameMs.length,
      };
    }

    if (fpsReadings.length > 0) {
      const avgFps =
        Math.round(
          (fpsReadings.reduce((a, b) => a + b, 0) / fpsReadings.length) * 10
        ) / 10;
      return {
        avgFps,
        onePercentLowFps: null,
        pointOnePercentLowFps: null,
        avgGpuTimeMs: null,
        sampleCount: fpsReadings.length,
      };
    }

    return {
      avgFps: 0,
      onePercentLowFps: null,
      pointOnePercentLowFps: null,
      avgGpuTimeMs: null,
      sampleCount: 0,
    };
  }

  /**
   * Selects the fastest working renderer (excluding crashed or black-screen runs).
   */
  public static selectBestRenderer(
    results: LabRunResult[]
  ): LabRunResult | null {
    const valid = results.filter(
      (r) => !r.crashed && !r.blackScreen && r.avgFps > 0
    );
    if (valid.length === 0) return null;
    return [...valid].sort((a, b) => b.avgFps - a.avgFps)[0];
  }
}
