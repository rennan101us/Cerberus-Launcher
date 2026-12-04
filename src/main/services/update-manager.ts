import { app, net, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import type { AppUpdaterEvent } from "@types";
import { logger } from "./logger";
import { WindowManager } from "./window-manager";

const GITHUB_OWNER = "rennan101us";
const GITHUB_REPO = "Cerberus-Launcher";
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const GITHUB_API_RELEASES_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=10`;

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GitHubRelease {
  tag_name: string;
  name?: string;
  body?: string;
  html_url: string;
  draft: boolean;
  prerelease: boolean;
  assets?: GitHubReleaseAsset[];
}

interface DownloadedUpdate {
  version: string;
  filePath: string;
  releaseUrl: string;
}

const normalizeVersion = (raw: string): string =>
  raw.trim().replace(/^v/i, "");

export const compareSemver = (aRaw: string, bRaw: string): number => {
  const a = normalizeVersion(aRaw);
  const b = normalizeVersion(bRaw);
  const [aMain, aPre = ""] = a.split("-", 2);
  const [bMain, bPre = ""] = b.split("-", 2);
  const aParts = aMain.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const bParts = bMain.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(aParts.length, bParts.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (aParts[i] ?? 0) - (bParts[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  if (!aPre && bPre) return 1;
  if (aPre && !bPre) return -1;
  if (aPre === bPre) return 0;
  return aPre.localeCompare(bPre, undefined, { numeric: true });
};

const pickMacAsset = (
  assets: GitHubReleaseAsset[] = []
): GitHubReleaseAsset | null => {
  const lower = (s: string) => s.toLowerCase();
  const isArm = process.arch === "arm64";
  const macAssets = assets.filter((a) => {
    const n = lower(a.name);
    return (
      (n.endsWith(".zip") || n.endsWith(".dmg")) &&
      !n.endsWith(".blockmap") &&
      (n.includes("mac") || n.includes("darwin") || n.includes("arm64") || n.endsWith(".dmg"))
    );
  });
  const archPreferred = macAssets.filter((a) =>
    isArm ? lower(a.name).includes("arm64") : !lower(a.name).includes("arm64")
  );
  const pool = archPreferred.length > 0 ? archPreferred : macAssets;
  return (
    pool.find((a) => lower(a.name).endsWith(".zip")) ??
    pool.find((a) => lower(a.name).endsWith(".dmg")) ??
    null
  );
};

const emitUpdaterEvent = (event: AppUpdaterEvent) => {
  try {
    WindowManager.sendToAppWindows("autoUpdaterEvent", event);
  } catch (err) {
    logger.warn("[UpdateManager] Failed to broadcast updater event:", err);
  }
};

export class UpdateManager {
  private static checking = false;
  private static downloadedUpdate: DownloadedUpdate | null = null;

  public static getDownloadedUpdate(): DownloadedUpdate | null {
    return this.downloadedUpdate;
  }

  public static async checkForUpdates(): Promise<boolean> {
    if (this.checking) return false;
    this.checking = true;
    emitUpdaterEvent({ type: "checking" });

    try {
      const currentVersion = app.getVersion();
      const response = await net.fetch(GITHUB_API_RELEASES_URL, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `Cerberus-Launcher/${currentVersion}`,
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        const message = `GitHub API returned HTTP ${response.status}`;
        logger.warn(`[UpdateManager] ${message}`);
        emitUpdaterEvent({ type: "error", message });
        return false;
      }

      const releases = (await response.json()) as GitHubRelease[];
      const latest = releases.find((r) => !r.draft);
      if (!latest) {
        emitUpdaterEvent({ type: "update-not-available", currentVersion });
        return false;
      }

      const remoteVersion = normalizeVersion(latest.tag_name);
      if (compareSemver(remoteVersion, currentVersion) <= 0) {
        emitUpdaterEvent({ type: "update-not-available", currentVersion });
        return false;
      }

      emitUpdaterEvent({
        type: "update-available",
        info: {
          version: remoteVersion,
          releaseUrl: latest.html_url || GITHUB_RELEASES_URL,
          notes: latest.body ?? "",
        },
      });

      const asset = pickMacAsset(latest.assets);
      if (!asset) {
        logger.info(
          `[UpdateManager] Update ${remoteVersion} found, no macOS asset attached.`
        );
        return true;
      }

      const filePath = await this.downloadAsset(asset);
      this.downloadedUpdate = {
        version: remoteVersion,
        filePath,
        releaseUrl: latest.html_url || GITHUB_RELEASES_URL,
      };
      emitUpdaterEvent({
        type: "update-downloaded",
        version: remoteVersion,
        filePath,
      });
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error ?? "Unknown error");
      logger.error("[UpdateManager] Check for updates failed:", error);
      emitUpdaterEvent({ type: "error", message });
      return false;
    } finally {
      this.checking = false;
    }
  }

  private static async downloadAsset(
    asset: GitHubReleaseAsset
  ): Promise<string> {
    const updateDir = path.join(app.getPath("temp"), "cerberus-update");
    fs.mkdirSync(updateDir, { recursive: true });
    const destPath = path.join(updateDir, asset.name);

    const response = await net.fetch(asset.browser_download_url, {
      headers: { "User-Agent": `Cerberus-Launcher/${app.getVersion()}` },
    });
    if (!response.ok || !response.body) {
      throw new Error(`Failed to download update asset (HTTP ${response.status})`);
    }

    const total =
      Number(response.headers.get("content-length")) || asset.size || 0;
    const writer = fs.createWriteStream(destPath);
    const reader = response.body.getReader();
    let transferred = 0;
    let lastEmit = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          writer.write(Buffer.from(value));
          transferred += value.byteLength;
          const now = Date.now();
          if (now - lastEmit >= 150) {
            lastEmit = now;
            const percent =
              total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 0;
            emitUpdaterEvent({
              type: "download-progress",
              percent,
              transferred,
              total,
            });
          }
        }
      }
      await new Promise<void>((resolve, reject) => {
        writer.end(() => resolve());
        writer.on("error", reject);
      });
      if (transferred <= 0 || (total > 0 && transferred !== total)) {
        try {
          fs.unlinkSync(destPath);
        } catch {
          // ignore cleanup failure
        }
        throw new Error(
          `Incomplete update download (${transferred}/${total} bytes)`
        );
      }
      emitUpdaterEvent({
        type: "download-progress",
        percent: 100,
        transferred,
        total: total || transferred,
      });
      return destPath;
    } catch (err) {
      writer.destroy();
      throw err;
    }
  }

  public static async restartAndInstallUpdate(): Promise<void> {
    const update = this.downloadedUpdate;
    if (!update || !fs.existsSync(update.filePath)) {
      await shell.openExternal(GITHUB_RELEASES_URL);
      return;
    }

    if (
      process.platform === "darwin" &&
      update.filePath.toLowerCase().endsWith(".zip")
    ) {
      const appBundleMatch = process.execPath.match(/^(.*\.app)\/Contents\/MacOS\//);
      if (appBundleMatch && app.isPackaged) {
        const targetApp = appBundleMatch[1];
        const extractDir = path.join(
          app.getPath("temp"),
          `cerberus-extract-${Date.now()}`
        );
        const backupApp = `${targetApp}.bak`;
        const script = [
          `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done`,
          `mkdir -p "${extractDir}"`,
          `if ditto -xk "${update.filePath}" "${extractDir}"; then`,
          `  NEW_APP=$(find "${extractDir}" -maxdepth 2 -name "*.app" | head -n 1)`,
          `  if [ -n "$NEW_APP" ]; then`,
          `    rm -rf "${backupApp}"`,
          `    if mv "${targetApp}" "${backupApp}"; then`,
          `      if mv "$NEW_APP" "${targetApp}"; then`,
          `        rm -rf "${backupApp}"`,
          `        xattr -cr "${targetApp}" 2>/dev/null || true`,
          `        open -a "${targetApp}"`,
          `      else`,
          `        mv "${backupApp}" "${targetApp}" 2>/dev/null || true`,
          `        open -a "${targetApp}"`,
          `      fi`,
          `    fi`,
          `  fi`,
          `fi`,
          `rm -rf "${extractDir}"`,
        ].join("\n");

        const child = spawn("/bin/sh", ["-c", script], {
          detached: true,
          stdio: "ignore",
        });
        child.unref();
        app.quit();
        return;
      }
    }

    await shell.openPath(update.filePath);
  }
}
