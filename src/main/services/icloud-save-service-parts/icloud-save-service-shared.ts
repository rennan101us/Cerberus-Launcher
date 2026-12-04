import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { GameShop } from "@types";

export const isSwitchShop = (shop: GameShop): boolean =>
  shop === "switch1" || shop === "switch2";

export function getMacNativeICloudRoot(): string {
  return path.join(
    getICloudDocsRoot(),
    "Cerberus Launcher",
    "Mac Native Saves"
  );
}

export function getSwitchLocalSaveDir(titleId: string): string {
  return path.join(
    os.homedir(),
    "Library",
    "Application Support",
    "NxNative",
    titleId.toUpperCase(),
    "save"
  );
}

export interface ICloudSaveMetadata {
  shop: GameShop;
  objectId: string;
  title: string;
  lastSyncedAt: string;
  fileCount: number;
  totalBytes: number;
  customSavePath?: string | null;
}

export function getICloudDocsRoot(): string {
  return path.join(
    os.homedir(),
    "Library",
    "Mobile Documents",
    "com~apple~CloudDocs"
  );
}

export function getCerberusICloudRoot(): string {
  return path.join(getICloudDocsRoot(), "Cerberus Launcher", "Windows Saves");
}

export function sanitizeSegment(input: string): string {
  return input
    .replace(/[:/\\?*"<>|]+/g, "_")
    .replace(/\s+/g, " ")
    .trim();
}

export function getFolderStats(dir: string): {
  fileCount: number;
  totalBytes: number;
} {
  if (!fs.existsSync(dir)) return { fileCount: 0, totalBytes: 0 };
  let fileCount = 0;
  let totalBytes = 0;

  const walk = (target: string) => {
    try {
      const stat = fs.statSync(target);
      if (stat.isFile()) {
        const base = path.basename(target);
        if (base === ".DS_Store" || base === "cerberus-icloud-meta.json")
          return;
        fileCount += 1;
        totalBytes += stat.size;
      } else if (stat.isDirectory()) {
        for (const entry of fs.readdirSync(target)) {
          walk(path.join(target, entry));
        }
      }
    } catch {
      // ignore inaccessible files
    }
  };
  walk(dir);
  return { fileCount, totalBytes };
}
