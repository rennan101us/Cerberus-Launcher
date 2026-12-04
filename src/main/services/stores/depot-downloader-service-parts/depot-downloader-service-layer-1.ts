import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { Download, DownloadProgress, StoreDownloadProgress } from "@types";
import { levelKeys } from "@main/level";
import { WindowManager } from "@main/services/window-manager";
import { StoreAccountStorage } from "../store-account-storage";
import { execFileAsync, DEPOT_DOWNLOADER_VERSION } from "./depot-downloader-service-shared";
import type { ActiveDepotDownload } from "./depot-downloader-service-shared";

export class DepotDownloaderServiceImplLayer1 {
  protected readonly storage = new StoreAccountStorage();

  protected readonly activeDownloads = new Map<string, ActiveDepotDownload>();

  protected getToolDir(): string {
    const dir = path.join(app.getPath("userData"), "stores", "depotdownloader");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  public getBinaryPath(): string {
    return path.join(this.getToolDir(), "DepotDownloader");
  }

  protected getDownloadUrl(): string {
    const archAsset =
      process.arch === "arm64"
        ? "DepotDownloader-macos-arm64.zip"
        : "DepotDownloader-macos-x64.zip";
    return `https://github.com/SteamRE/DepotDownloader/releases/download/${DEPOT_DOWNLOADER_VERSION}/${archAsset}`;
  }

  protected hasCachedCredentials(): boolean {
    const configPath = path.join(this.getToolDir(), "DepotDownloader.config");
    if (!fs.existsSync(configPath)) return false;
    try {
      return fs.statSync(configPath).size > 20;
    } catch {
      return false;
    }
  }

  public getActiveDownloads(): StoreDownloadProgress[] {
    return Array.from(this.activeDownloads.values()).map((d) => d.progress);
  }

  protected async emitProgress(
    entry: ActiveDepotDownload,
    downloadRecord?: Download | null
  ): Promise<void> {
    WindowManager.sendToAppWindows(
      "on-store-download-progress",
      entry.progress
    );

    if (!downloadRecord) return;
    const gameId = levelKeys.game("steam", entry.appId);
    const packet: DownloadProgress = {
      downloadSpeed: entry.progress.speedBytesPerSecond ?? 0,
      timeRemaining: -1,
      numPeers: 0,
      numSeeds: 0,
      isDownloadingMetadata: entry.progress.status === "preparing",
      isCheckingFiles: false,
      progress: entry.progress.progress,
      gameId,
      download: downloadRecord,
    };
    WindowManager.sendToAppWindows("on-download-progress", packet);
  }

  public async ensureBinary(
    onStatus?: (message: string) => void
  ): Promise<string> {
    const binPath = this.getBinaryPath();
    if (fs.existsSync(binPath)) return binPath;

    const toolDir = this.getToolDir();
    const zipPath = path.join(toolDir, "DepotDownloader.zip");
    const url = this.getDownloadUrl();

    onStatus?.("Baixando DepotDownloader oficial (macOS)...");
    const response = await fetch(url, { redirect: "follow" });
    if (!response.ok || !response.body) {
      throw new Error(
        `Falha ao baixar DepotDownloader (${response.status} ${response.statusText})`
      );
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    await fs.promises.writeFile(zipPath, buffer);

    onStatus?.("Extraindo DepotDownloader...");
    await execFileAsync("/usr/bin/unzip", ["-o", zipPath, "-d", toolDir]);
    await fs.promises.rm(zipPath, { force: true }).catch(() => {});

    if (!fs.existsSync(binPath)) {
      throw new Error("DepotDownloader não encontrado após extração");
    }

    await fs.promises.chmod(binPath, 0o755);
    await execFileAsync("/usr/bin/xattr", [
      "-d",
      "com.apple.quarantine",
      binPath,
    ]).catch(() => {});

    return binPath;
  }
}
