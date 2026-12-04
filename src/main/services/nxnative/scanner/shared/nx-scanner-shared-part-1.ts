import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { NxPortedGame, NxRomGame, SwitchGeneration } from "@types";

export const ALLOWED_ROM_EXTS = new Set([
  ".nsp",
  ".nsz",
  ".nzs",
  ".xci",
  ".xcz",
  ".nup",
]);

export const SKIPPED_DIRS = new Set([
  "staging",
  "shader",
  "extract",
  "romfs",
  "exefs",
  "pso",
  "logs",
  "tools",
  "font",
  "aoc",
  ".git",
  "node_modules",
  ".build",
  "build",
]);

export const TID_BRACKET_RE = /\[([0-9A-Fa-f]{16})\]/;

export const TID_LOOSE_RE =
  /(?:^|[^0-9A-Fa-f])((?:0100|0400)[0-9A-Fa-f]{12})(?:[^0-9A-Fa-f]|$)/;

export const VERSION_RE = /\[v([0-9]+)\]|v([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i;

export const ACTIVE_OR_USER_DOWNLOAD_STATES = new Set([
  "active",
  "waiting",
  "paused",
  "seeding",
  "error",
]);

export interface NupBinaryMetadata {
  titleId: string | null;
  updateCount: number;
  dlcCount: number;
}

export interface UnifiedSwitchGameBucket {
  key: string;
  shop: SwitchGeneration;
  objectId: string;
  titleId: string | null;
  title: string;
  rom: NxRomGame | null;
  macApp: NxPortedGame | null;
  iosIpa: NxPortedGame | null;
  androidApk: NxPortedGame | null;
}

export function cleanGameTitle(filename: string): string {
  return filename
    .replace(/\.(nsp|nsz|nzs|xci|xcz|nup|app|ipa|apk)$/i, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(base|update|dlc|switch\s*2?|v\d+(?:\.\d+)*)\b/gi, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function readPlistJson(plistPath: string): Record<string, unknown> | null {
  if (!fs.existsSync(plistPath)) return null;
  try {
    const out = execFileSync(
      "/usr/bin/plutil",
      ["-convert", "json", "-o", "-", plistPath],
      {
        encoding: "utf8",
        timeout: 3000,
      }
    );
    return JSON.parse(out) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function readPlistJsonFromBuffer(
  plistData: Buffer
): Record<string, unknown> | null {
  if (!plistData.length) return null;
  try {
    const out = execFileSync(
      "/usr/bin/plutil",
      ["-convert", "json", "-o", "-", "-"],
      {
        input: plistData,
        encoding: "utf8",
        timeout: 3000,
      }
    );
    return JSON.parse(out) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function getDirSizeBytes(targetPath: string, depth = 0): number {
  if (depth > 3) return 0;
  try {
    const stat = fs.statSync(targetPath);
    if (!stat.isDirectory()) return stat.size;
    let total = 0;
    for (const entry of fs.readdirSync(targetPath)) {
      if (entry.startsWith("._")) continue;
      total += getDirSizeBytes(path.join(targetPath, entry), depth + 1);
    }
    return total;
  } catch {
    return 0;
  }
}

export function extractTitleIdFromPFS0(filePath: string): string | null {
  const ext = path.extname(filePath).toLowerCase();
  if (ext !== ".nsp" && ext !== ".nsz" && ext !== ".nzs") return null;

  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, "r");
    const header = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, header, 0, 16, 0);
    if (bytesRead < 16) return null;
    if (header.subarray(0, 4).toString("ascii") !== "PFS0") return null;

    const numFiles = header.readUInt32LE(4);
    const strTableSize = header.readUInt32LE(8);
    if (
      numFiles === 0 ||
      numFiles >= 2048 ||
      strTableSize === 0 ||
      strTableSize >= 262_144
    ) {
      return null;
    }

    const entriesBytes = numFiles * 24;
    const bodyLen = entriesBytes + strTableSize;
    const body = Buffer.alloc(bodyLen);
    const bodyRead = fs.readSync(fd, body, 0, bodyLen, 16);
    if (bodyRead < bodyLen) return null;

    const rawStrings = body
      .subarray(entriesBytes, entriesBytes + strTableSize)
      .toString("ascii");
    const tikMatch = /([0-9A-Fa-f]{16})[0-9A-Fa-f]{16}\.tik/.exec(rawStrings);
    return tikMatch?.[1]?.toUpperCase() ?? null;
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close failure
      }
    }
  }
}
