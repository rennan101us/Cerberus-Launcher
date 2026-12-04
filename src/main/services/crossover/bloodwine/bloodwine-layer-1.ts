import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BloodWineRuntimeMode, BloodWineRuntimeStatus } from "@types";
import { CerberusPathsService } from "../../cerberus-paths";
import { APPLE_GPTK_DOWNLOAD_URL, readPlistVersion } from "./bloodwine-shared";

export class BloodWineRuntimeServiceLayer1 {
  protected static runtimeMode: BloodWineRuntimeMode = "crossover";

  protected static cachedRuntimeRoot: string | null = null;

  public static setRuntimeMode(mode: BloodWineRuntimeMode): void {
    this.runtimeMode = mode;
  }

  public static getRuntimeMode(): BloodWineRuntimeMode {
    return this.runtimeMode;
  }

  public static getRuntimeRoot(): string {
    if (this.cachedRuntimeRoot) return this.cachedRuntimeRoot;
    return path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "cerberus",
      "Runtimes",
      "BloodWine"
    );
  }

  public static async resolveRuntimeRoot(): Promise<string> {
    try {
      const cacheRoot = await CerberusPathsService.getCacheRoot();
      this.cachedRuntimeRoot = path.join(cacheRoot, "Runtimes", "BloodWine");
    } catch {
      this.cachedRuntimeRoot = this.getRuntimeRoot();
    }
    return this.cachedRuntimeRoot;
  }

  public static getBinaryPath(
    binaryName: "wine" | "wineserver" | "wineboot"
  ): string | null {
    const root = this.getRuntimeRoot();
    const candidates = [
      path.join(root, "bin", binaryName),
      path.join(root, "wine", "bin", binaryName),
      path.join(
        root,
        "Wine Crossover.app",
        "Contents",
        "Resources",
        "wine",
        "bin",
        binaryName
      ),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  }

  public static getGptkLibDir(): string {
    return path.join(this.getRuntimeRoot(), "lib64", "apple_gptk");
  }

  public static getDxmtDir(): string {
    return path.join(this.getRuntimeRoot(), "lib64", "dxmt");
  }

  public static async getStatus(): Promise<BloodWineRuntimeStatus> {
    const runtimeRoot = await this.resolveRuntimeRoot();
    const wineBinaryPath = this.getBinaryPath("wine");
    const wineserverBinaryPath = this.getBinaryPath("wineserver");
    const gptkDir = this.getGptkLibDir();
    const d3dmetalFramework = path.join(
      gptkDir,
      "external",
      "D3DMetal.framework"
    );
    const d3dmetalVersion = await readPlistVersion(
      path.join(d3dmetalFramework, "Versions", "A", "Resources", "Info.plist")
    );
    const metaPath = path.join(runtimeRoot, "runtime-meta.json");
    let engineVersion: string | null = null;
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as {
          engineVersion?: string;
        };
        engineVersion = meta.engineVersion ?? null;
      } catch {
        // ignore invalid metadata
      }
    }

    return {
      installed: Boolean(wineBinaryPath),
      runtimeRoot,
      wineBinaryPath,
      wineserverBinaryPath,
      engineVersion,
      d3dmetalInstalled: fs.existsSync(d3dmetalFramework),
      d3dmetalVersion,
      dxmtInstalled: fs.existsSync(this.getDxmtDir()),
      activeMode: this.runtimeMode,
      appleGptkUrl: APPLE_GPTK_DOWNLOAD_URL,
    };
  }
}
