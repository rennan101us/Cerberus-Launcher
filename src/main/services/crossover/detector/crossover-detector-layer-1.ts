import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import type { CrossOverStatus, MacHardwareSpecs } from "@types";
import { logger } from "../../logger";
import { BloodWineRuntimeService } from "../bloodwine-runtime-service";
import {
  execFileAsync,
  DEFAULT_BOTTLE_NAME,
  CROSSOVER_FEED_URL,
} from "./crossover-detector-shared";

export class CrossOverDetectorLayer1 {
  protected static customAppPath: string | null = null;

  protected static cachedStatus: CrossOverStatus | null = null;

  protected static cachedHardwareSpecs: MacHardwareSpecs | null = null;

  protected static lastCheckTime = 0;

  protected static readonly CACHE_TTL_MS = 5 * 60_000;

  protected static cachedLatestRelease: {
    version: string | null;
    build: string | null;
    downloadUrl: string | null;
  } = { version: null, build: null, downloadUrl: null };

  protected static isCheckingRelease = false;

  public static setCustomAppPath(appPath: string | null): void {
    const trimmed = appPath?.trim() || null;
    this.customAppPath = trimmed;
    this.cachedStatus = null;
    this.lastCheckTime = 0;
  }

  public static getCustomAppPath(): string | null {
    return this.customAppPath;
  }

  public static getPotentialAppPaths(): string[] {
    const homeDir = os.homedir();
    const paths = [
      "/Applications/CrossOver.app",
      path.join(homeDir, "Applications", "CrossOver.app"),
    ];
    if (this.customAppPath) {
      paths.unshift(this.customAppPath);
    }
    return paths;
  }

  public static findCrossOverApp(): string | null {
    for (const appPath of this.getPotentialAppPaths()) {
      if (fs.existsSync(appPath)) {
        return appPath;
      }
    }
    return null;
  }

  public static getBinaryPath(
    binaryName: "wine" | "cxbottle" | "cxstart" | "wineserver"
  ): string | null {
    if (
      BloodWineRuntimeService.getRuntimeMode() === "bloodwine_standalone" &&
      (binaryName === "wine" || binaryName === "wineserver")
    ) {
      const standaloneBin = BloodWineRuntimeService.getBinaryPath(binaryName);
      if (standaloneBin) return standaloneBin;
    }

    const appPath = this.findCrossOverApp();
    if (!appPath) return null;

    const binPath = path.join(
      appPath,
      "Contents",
      "SharedSupport",
      "CrossOver",
      "bin",
      binaryName
    );

    return fs.existsSync(binPath) ? binPath : null;
  }

  public static async getInstalledVersion(appPath: string): Promise<{
    version: string | null;
    build: string | null;
  }> {
    const plistPath = path.join(appPath, "Contents", "Info.plist");
    if (!fs.existsSync(plistPath)) {
      return { version: null, build: null };
    }

    try {
      const { stdout: versionOut } = await execFileAsync(
        "/usr/bin/defaults",
        ["read", plistPath, "CFBundleShortVersionString"],
        { timeout: 3000 }
      );
      const { stdout: buildOut } = await execFileAsync(
        "/usr/bin/defaults",
        ["read", plistPath, "CFBundleVersion"],
        { timeout: 3000 }
      ).catch(() => ({ stdout: "" }));

      return {
        version: versionOut.trim() || null,
        build: buildOut.trim() || null,
      };
    } catch {
      return { version: null, build: null };
    }
  }

  public static detectBottleFromPath(
    filePath: string,
    bottlesDir?: string
  ): string | null {
    if (!filePath) return null;
    const normalized = path.resolve(filePath);

    // 1. Direct regex match on path: .../Bottles/<BottleName>/...
    const match = normalized.match(
      /[/\\](?:CrossOver[/\\])?Bottles[/\\]([^/\\]+)/i
    );
    if (match && match[1]) {
      return match[1];
    }

    // 2. Relative check if bottlesDir is provided
    if (bottlesDir) {
      const rel = path.relative(bottlesDir, normalized);
      if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
        const seg = rel.split(path.sep)[0];
        if (seg) return seg;
      }
    }

    return null;
  }

  public static async getBottlesDirectory(): Promise<string> {
    const homeDir = os.homedir();
    const defaultDir = path.join(
      homeDir,
      "Library",
      "Application Support",
      "CrossOver",
      "Bottles"
    );

    const plistPath = path.join(
      homeDir,
      "Library",
      "Preferences",
      "com.codeweavers.CrossOver.plist"
    );

    if (fs.existsSync(plistPath)) {
      try {
        const { stdout } = await execFileAsync(
          "/usr/bin/defaults",
          ["read", plistPath, "BottleDir"],
          { timeout: 3000 }
        );
        const configuredDir = stdout.trim();
        if (configuredDir && fs.existsSync(configuredDir)) {
          return configuredDir;
        }
      } catch {
        // Fallback to default
      }
    }

    return defaultDir;
  }

  public static async listBottles(bottlesDir: string): Promise<string[]> {
    if (!fs.existsSync(bottlesDir)) {
      return [];
    }

    try {
      const entries = await fs.promises.readdir(bottlesDir, {
        withFileTypes: true,
      });
      const bottles: string[] = [];

      for (const entry of entries) {
        if (entry.isDirectory()) {
          const bottleConf = path.join(bottlesDir, entry.name, "cxbottle.conf");
          const systemReg = path.join(bottlesDir, entry.name, "system.reg");
          if (fs.existsSync(bottleConf) || fs.existsSync(systemReg)) {
            bottles.push(entry.name);
          }
        }
      }

      const unique = Array.from(new Set(bottles));
      unique.sort((a, b) => {
        if (a === DEFAULT_BOTTLE_NAME) return -1;
        if (b === DEFAULT_BOTTLE_NAME) return 1;
        return a.localeCompare(b);
      });
      return unique;
    } catch (error) {
      logger.error("[BloodWine] Error listing bottles", error);
      return [];
    }
  }

  public static async checkLatestRelease(): Promise<{
    version: string | null;
    build: string | null;
    downloadUrl: string | null;
  }> {
    try {
      const response = await fetch(CROSSOVER_FEED_URL, {
        headers: {
          "User-Agent": "CrossOver/26.3.0 Sparkle/1.26.0",
        },
        signal: AbortSignal.timeout(6000),
      });

      if (!response.ok) {
        return { version: null, build: null, downloadUrl: null };
      }

      const xmlText = await response.text();

      // Extract latest item enclosure
      const enclosureMatch = xmlText.match(/<enclosure\s+([^>]+)\/>/i);
      if (!enclosureMatch) {
        return { version: null, build: null, downloadUrl: null };
      }

      const attributes = enclosureMatch[1];
      const urlMatch = attributes.match(/url="([^"]+)"/i);
      const verMatch = attributes.match(
        /(?:sparkle:)?shortVersionString="([^"]+)"/i
      );
      const buildMatch = attributes.match(/(?:sparkle:)?version="([^"]+)"/i);

      return {
        version: verMatch ? verMatch[1] : null,
        build: buildMatch ? buildMatch[1] : null,
        downloadUrl: urlMatch ? urlMatch[1] : null,
      };
    } catch (error) {
      logger.warn("[BloodWine] Failed to check for latest release", error);
      return { version: null, build: null, downloadUrl: null };
    }
  }
}
