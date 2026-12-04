import fs from "node:fs";
import path from "node:path";
import { type ChildProcess } from "node:child_process";
import type { NxBuildEstimate, NxBuildJobEvent, NxMetalToolchainInfo } from "@types";
import { NxPathsService } from "../nx-paths";
import { execFileAsync } from "./nx-build-shared";

export class NxBuildServiceLayer1 {
  protected static activeProcess: ChildProcess | null = null;

  protected static activeJob: NxBuildJobEvent | null = null;

  protected static isCancelled = false;

  protected static metalCache: {
    at: number;
    value: NxMetalToolchainInfo;
  } | null = null;

  protected static estimateCache = new Map<
    string,
    { at: number; value: NxBuildEstimate }
  >();

  public static getActiveJob(): NxBuildJobEvent | null {
    return this.activeJob;
  }

  public static async detectMetalToolchain(
    force = false
  ): Promise<NxMetalToolchainInfo> {
    if (!force && this.metalCache && Date.now() - this.metalCache.at < 60_000) {
      return this.metalCache.value;
    }

    const nxRepo = await NxPathsService.resolveNxnativePath();
    let rawVersion = "";
    try {
      const { stdout } = await execFileAsync(
        "/usr/bin/xcrun",
        ["-sdk", "macosx", "metal", "--version"],
        { encoding: "utf8", timeout: 4000 }
      );
      rawVersion = stdout.split(/\r?\n/)[0]?.trim() || "";
    } catch {
      const fallback: NxMetalToolchainInfo = {
        rawVersion: "",
        shortVersion: "Metal Not Found",
        isAvailable: false,
        isVerified: false,
      };
      this.metalCache = { at: Date.now(), value: fallback };
      return fallback;
    }

    if (!rawVersion) {
      const fallback: NxMetalToolchainInfo = {
        rawVersion: "",
        shortVersion: "Metal Not Found",
        isAvailable: false,
        isVerified: false,
      };
      this.metalCache = { at: Date.now(), value: fallback };
      return fallback;
    }

    const verMatch = /version\s+([^\s]+)/i.exec(rawVersion);
    const shortVersion = verMatch
      ? `Metal v${verMatch[1]}`
      : "Metal (Detected)";

    let isVerified = false;
    if (nxRepo.isValid) {
      const lockPath = path.join(
        nxRepo.path,
        "dm",
        "gfx",
        "tools",
        "dmsh_chain.lock"
      );
      if (fs.existsSync(lockPath)) {
        const content = fs.readFileSync(lockPath, "utf8");
        for (const line of content.split(/\r?\n/)) {
          if (line.startsWith("metal_macosx")) {
            const parts = line.split("\t");
            const want = parts[1]?.trim();
            if (want && (rawVersion === want || rawVersion.includes(want))) {
              isVerified = true;
            }
          }
        }
      }
    }

    const result: NxMetalToolchainInfo = {
      rawVersion,
      shortVersion,
      isAvailable: true,
      isVerified,
    };
    this.metalCache = { at: Date.now(), value: result };
    return result;
  }
}
