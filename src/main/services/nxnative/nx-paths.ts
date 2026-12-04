import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { NxSystemHardwareInfo } from "@types";
import { NxPathsServiceLayer2 } from "./paths/nx-paths-layer-2";
export * from "./paths/nx-paths-shared";

export class NxPathsService extends NxPathsServiceLayer2 {
  public static getHardwareInfo(): NxSystemHardwareInfo {
    let chipName = "Apple Silicon";
    try {
      const brand = execFileSync(
        "/usr/sbin/sysctl",
        ["-n", "machdep.cpu.brand_string"],
        {
          encoding: "utf8",
          timeout: 2000,
        }
      ).trim();
      if (brand) chipName = brand;
    } catch {
      chipName = os.cpus()[0]?.model || "Apple Silicon";
    }

    const coreCount = os.cpus().length || 8;
    const physicalRamGB = Math.max(
      1,
      Math.round(os.totalmem() / (1024 * 1024 * 1024))
    );

    let supports120Hz = false;
    try {
      const sp = execFileSync(
        "/usr/sbin/system_profiler",
        ["SPDisplaysDataType"],
        {
          encoding: "utf8",
          timeout: 3000,
        }
      );
      supports120Hz = /120\s*Hz|ProMotion/i.test(sp);
    } catch {
      supports120Hz = false;
    }

    return { chipName, coreCount, physicalRamGB, supports120Hz };
  }

  public static getDiskFreeBytes(targetDir: string): number {
    try {
      const resolved = fs.existsSync(targetDir)
        ? targetDir
        : path.dirname(targetDir);
      const stat = fs.statfsSync(resolved);
      return Number(stat.bavail) * Number(stat.bsize);
    } catch {
      return 0;
    }
  }

  public static migrateDirectoryContents(
    sourceDir: string,
    targetDir: string
  ): { ok: boolean; error?: string } {
    const src = path.resolve(sourceDir);
    const dst = path.resolve(targetDir);
    if (src === dst) return { ok: true };
    if (dst.startsWith(src + path.sep) || src.startsWith(dst + path.sep)) {
      return { ok: true };
    }

    try {
      fs.mkdirSync(dst, { recursive: true });
      if (!fs.existsSync(src)) return { ok: true };
      const entries = fs.readdirSync(src);
      for (const entry of entries) {
        if (entry.startsWith(".")) continue;
        const srcEntry = path.join(src, entry);
        const dstEntry = path.join(dst, entry);
        fs.cpSync(srcEntry, dstEntry, { recursive: true, force: true });
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
