import type { CrossOverStatus, MacChipFamily, MacChipTier } from "@types";
import { CrossOverDetectorLayer1 } from "./crossover-detector-layer-1";
import { DEFAULT_BOTTLE_NAME } from "./crossover-detector-shared";

export class CrossOverDetectorLayer2 extends CrossOverDetectorLayer1 {
  public static isNewerVersion(
    currentVer: string | null,
    latestVer: string | null
  ): boolean {
    if (!currentVer || !latestVer) return false;
    const curParts = currentVer.split(".").map((n) => parseInt(n, 10) || 0);
    const latParts = latestVer.split(".").map((n) => parseInt(n, 10) || 0);

    for (let i = 0; i < Math.max(curParts.length, latParts.length); i++) {
      const cur = curParts[i] ?? 0;
      const lat = latParts[i] ?? 0;
      if (lat > cur) return true;
      if (lat < cur) return false;
    }
    return false;
  }

  public static async getStatus(
    forceRefresh = false
  ): Promise<CrossOverStatus> {
    const now = Date.now();
    if (
      !forceRefresh &&
      this.cachedStatus &&
      now - this.lastCheckTime < this.CACHE_TTL_MS
    ) {
      return this.cachedStatus;
    }

    const appPath = this.findCrossOverApp();
    const installed = appPath !== null;

    let version: string | null = null;
    let build: string | null = null;
    if (appPath) {
      const verInfo = await this.getInstalledVersion(appPath);
      version = verInfo.version;
      build = verInfo.build;
    }

    const bottlesDir = await this.getBottlesDirectory();
    const detectedBottles = await this.listBottles(bottlesDir);

    const defaultBottle = DEFAULT_BOTTLE_NAME;
    const bottles = Array.from(
      new Set([DEFAULT_BOTTLE_NAME, ...detectedBottles])
    );

    // Refresh latest release asynchronously so UI modals never block on network calls
    if (
      !this.isCheckingRelease &&
      (forceRefresh || !this.cachedLatestRelease.version)
    ) {
      this.isCheckingRelease = true;
      void this.checkLatestRelease()
        .then((latest) => {
          this.cachedLatestRelease = latest;
          if (this.cachedStatus) {
            this.cachedStatus = {
              ...this.cachedStatus,
              updateAvailable:
                this.cachedStatus.installed &&
                this.isNewerVersion(this.cachedStatus.version, latest.version),
              latestVersion: latest.version,
              downloadUrl: latest.downloadUrl,
            };
          }
        })
        .finally(() => {
          this.isCheckingRelease = false;
        });
    }

    const latestRelease = this.cachedLatestRelease;
    const updateAvailable =
      installed && this.isNewerVersion(version, latestRelease.version);

    const status: CrossOverStatus = {
      installed,
      version,
      build,
      appPath,
      bottlesDir,
      bottles,
      defaultBottle,
      updateAvailable,
      latestVersion: latestRelease.version,
      downloadUrl: latestRelease.downloadUrl,
    };

    this.cachedStatus = status;
    this.lastCheckTime = now;
    return status;
  }

  protected static parseChipFamily(chipName: string): {
    family: MacChipFamily;
    tier: MacChipTier;
    isAppleSilicon: boolean;
  } {
    const normalized = chipName.toUpperCase();
    let family: MacChipFamily = "Unknown";
    if (/\bM5\b/.test(normalized)) family = "M5";
    else if (/\bM4\b/.test(normalized)) family = "M4";
    else if (/\bM3\b/.test(normalized)) family = "M3";
    else if (/\bM2\b/.test(normalized)) family = "M2";
    else if (/\bM1\b/.test(normalized)) family = "M1";
    else if (/INTEL|CORE|XEON/.test(normalized)) family = "Intel";

    let tier: MacChipTier = "unknown";
    if (/\bULTRA\b/.test(normalized)) tier = "ultra";
    else if (/\bMAX\b/.test(normalized)) tier = "max";
    else if (/\bPRO\b/.test(normalized)) tier = "pro";
    else if (family !== "Intel" && family !== "Unknown") tier = "base";

    const isAppleSilicon =
      family === "M1" ||
      family === "M2" ||
      family === "M3" ||
      family === "M4" ||
      family === "M5" ||
      /APPLE/i.test(chipName) ||
      process.arch === "arm64";

    return { family, tier, isAppleSilicon };
  }

  protected static estimateDefaultGpuCores(
    family: MacChipFamily,
    tier: MacChipTier
  ): number | null {
    if (family === "Intel" || family === "Unknown") return null;
    if (tier === "ultra") return 60;
    if (tier === "max") return 32;
    if (tier === "pro") return 16;
    return family === "M1" || family === "M2" ? 8 : 10;
  }
}
