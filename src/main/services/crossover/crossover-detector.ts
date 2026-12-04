import os from "node:os";
import type { MacHardwareSpecs } from "@types";
import { CrossOverDetectorLayer2 } from "./detector/crossover-detector-layer-2";
import { execFileAsync } from "./detector/crossover-detector-shared";
export * from "./detector/crossover-detector-shared";

export class CrossOverDetector extends CrossOverDetectorLayer2 {
  public static async getMacHardwareSpecs(): Promise<MacHardwareSpecs> {
    if (this.cachedHardwareSpecs) {
      return this.cachedHardwareSpecs;
    }

    let chipName = os.cpus()[0]?.model?.trim() || "Apple Silicon";
    try {
      const { stdout } = await execFileAsync(
        "/usr/sbin/sysctl",
        ["-n", "machdep.cpu.brand_string"],
        { timeout: 2000 }
      );
      if (stdout.trim()) {
        chipName = stdout.trim();
      }
    } catch {
      // Fallback to os.cpus() model
    }

    const cpuCoresTotal = Math.max(1, os.cpus().length || 8);
    const ramGB = Math.max(1, Math.round(os.totalmem() / (1024 * 1024 * 1024)));

    let cpuPerformanceCores: number | null = null;
    let cpuEfficiencyCores: number | null = null;
    try {
      const { stdout } = await execFileAsync(
        "/usr/sbin/sysctl",
        ["-n", "hw.perflevel0.physicalcpu", "hw.perflevel1.physicalcpu"],
        { timeout: 2000 }
      );
      const lines = stdout
        .trim()
        .split(/\r?\n/)
        .map((val) => parseInt(val.trim(), 10));
      if (Number.isFinite(lines[0]) && lines[0] > 0) {
        cpuPerformanceCores = lines[0];
      }
      if (Number.isFinite(lines[1]) && lines[1] > 0) {
        cpuEfficiencyCores = lines[1];
      }
    } catch {
      // Optional on non-Apple Silicon systems
    }

    let gpuCores: number | null = null;
    try {
      const { stdout } = await execFileAsync(
        "/usr/sbin/ioreg",
        ["-r", "-c", "AGXAccelerator", "-d", "1"],
        { timeout: 2500 }
      );
      const match = stdout.match(/"gpu-core-count"\s*=\s*(\d+)/i);
      if (match && match[1]) {
        const parsed = parseInt(match[1], 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          gpuCores = parsed;
        }
      }
    } catch {
      // Ignore and try system_profiler fallback
    }

    if (gpuCores === null) {
      try {
        const { stdout } = await execFileAsync(
          "/usr/sbin/system_profiler",
          ["SPDisplaysDataType"],
          { timeout: 3500 }
        );
        const match = stdout.match(/Total Number of Cores:\s*(\d+)/i);
        if (match && match[1]) {
          const parsed = parseInt(match[1], 10);
          if (Number.isFinite(parsed) && parsed > 0) {
            gpuCores = parsed;
          }
        }
      } catch {
        // Fallback to heuristic
      }
    }

    const { family, tier, isAppleSilicon } = this.parseChipFamily(chipName);
    if (gpuCores === null && isAppleSilicon) {
      gpuCores = this.estimateDefaultGpuCores(family, tier);
    }

    const specs: MacHardwareSpecs = {
      chipName,
      chipFamily: family,
      chipTier: tier,
      ramGB,
      cpuCoresTotal,
      cpuPerformanceCores,
      cpuEfficiencyCores,
      gpuCores,
      isAppleSilicon,
    };

    this.cachedHardwareSpecs = specs;
    return specs;
  }
}
