import fs from "node:fs";
import path from "node:path";
import type { GameShop } from "@types";
import { WindowManager } from "@main/services/window-manager";
import { computeInstallerProgressPercent } from "./installer-silent-args";

export interface InstallerProgressPayload {
  shop: GameShop;
  objectId: string;
  progress: number | null;
}

const lastSentByGame = new Map<
  string,
  { progress: number | null; sentAt: number }
>();

export const emitInstallerProgress = (
  shop: GameShop,
  objectId: string,
  progress: number | null
): void => {
  const key = `${shop}:${objectId}`;
  const clamped =
    progress === null ? null : Math.max(0, Math.min(100, Math.round(progress)));
  const now = Date.now();
  const prev = lastSentByGame.get(key);

  const isBoundary = clamped === 0 || clamped === 100 || clamped === null;
  if (
    !isBoundary &&
    prev &&
    prev.progress === clamped &&
    now - prev.sentAt < 1000
  ) {
    return;
  }

  if (clamped === null || clamped === 100) {
    lastSentByGame.delete(key);
  } else {
    lastSentByGame.set(key, { progress: clamped, sentAt: now });
  }

  WindowManager.sendToAppWindows("on-installer-progress", {
    shop,
    objectId,
    progress: clamped,
  } satisfies InstallerProgressPayload);
};

const getDirectorySizeBytes = async (
  dirPath: string,
  depth = 0
): Promise<number> => {
  if (depth > 4) return 0;
  let total = 0;
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".fgtmp") continue;
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += await getDirectorySizeBytes(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const stat = await fs.promises.stat(fullPath).catch(() => null);
        if (stat) total += stat.size;
      }
    }
  } catch {
    // ignore missing or locked dirs
  }
  return total;
};

export const startDirectoryProgressMonitor = (options: {
  shop: GameShop;
  objectId: string;
  targetDir: string;
  expectedBytes: number;
  intervalMs?: number;
}): ((finalSuccess?: boolean) => void) => {
  const { shop, objectId, targetDir, expectedBytes, intervalMs = 1500 } = options;

  emitInstallerProgress(shop, objectId, 0);

  let stopped = false;
  let inFlight = false;

  const timer = setInterval(() => {
    if (stopped || inFlight) return;
    inFlight = true;
    void getDirectorySizeBytes(targetDir)
      .then((bytes) => {
        if (stopped) return;
        const pct = computeInstallerProgressPercent(bytes, expectedBytes);
        emitInstallerProgress(shop, objectId, pct);
      })
      .finally(() => {
        inFlight = false;
      });
  }, intervalMs);

  return (finalSuccess = false) => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    emitInstallerProgress(shop, objectId, finalSuccess ? 100 : null);
  };
};
