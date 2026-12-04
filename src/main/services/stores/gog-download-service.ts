import fs from "node:fs/promises";
import path from "node:path";
import type { Download, DownloadProgress, StoreDownloadProgress } from "@types";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { getDownloadsPath } from "@main/events/helpers/get-downloads-path";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { LocalNotificationManager } from "@main/services/notifications/local-notifications";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover/crossover-detector";
import { Downloader } from "@shared";
import { type GogInstaller, sanitizeGogFolderName } from "./gog-download-types";
import { transferGogPart } from "./gog-stream-helper";
import { GogProductResolver } from "./gog-product-resolver";

export * from "./gog-download-types";

interface Transfer {
  controller: AbortController;
  progress: StoreDownloadProgress;
  done: Promise<void>;
}

const gogKey = (id: string) => levelKeys.game("gog", id);

class GogDownloadServiceImpl {
  private readonly active = new Map<string, Transfer>();
  private readonly controls = new Map<string, Promise<void>>();

  private async serialize<T>(gameId: string, operation: () => Promise<T>): Promise<T> {
    const task = (this.controls.get(gameId) ?? Promise.resolve()).then(operation);
    const tail = task.then(() => {}, () => {});
    this.controls.set(gameId, tail);
    try {
      return await task;
    } finally {
      if (this.controls.get(gameId) === tail) this.controls.delete(gameId);
    }
  }

  public getActiveDownloads(): StoreDownloadProgress[] {
    return Array.from(this.active.values(), (transfer) => transfer.progress);
  }

  public isRunning(gameId: string) {
    return this.active.has(gameId);
  }

  public getProductDownloads = GogProductResolver.getProductDownloads;
  public resolveDownlink = GogProductResolver.resolveDownlink;

  private emit(transfer: Transfer, record: Download) {
    if (transfer.controller.signal.aborted) return;
    WindowManager.sendToAppWindows("on-store-download-progress", transfer.progress);
    if (record.status === "error") {
      WindowManager.sendToAppWindows("on-download-progress", null);
      WindowManager.sendDownloadsUpdated();
      return;
    }
    const packet: DownloadProgress = {
      downloadSpeed: transfer.progress.speedBytesPerSecond ?? 0,
      timeRemaining: -1,
      numPeers: 0,
      numSeeds: 0,
      isDownloadingMetadata: transfer.progress.status === "preparing",
      isCheckingFiles: false,
      progress: record.progress,
      gameId: gogKey(record.objectId),
      download: record,
    };
    WindowManager.sendToAppWindows("on-download-progress", packet);
  }

  private async selectInstaller(gameId: string, previous?: Download["gog"], signal?: AbortSignal) {
    const downloads = await this.getProductDownloads(gameId, signal);
    signal?.throwIfAborted();
    const mac = downloads?.macInstallers.filter((entry) => entry.files.length) ?? [];
    const windows = downloads?.windowsInstallers.filter((entry) => entry.files.length) ?? [];
    const chosen = previous
      ? (previous.platform === "mac" ? mac : windows).find((entry) => entry.id === previous.installerId)
      : (process.platform === "darwin" ? mac[0] : undefined) ?? windows[0];
    if (!chosen) throw new Error("Nenhum arquivo instalador disponível. Confira a conexão da conta GOG.");
    return chosen;
  }

  public async startDownload(params: { gameId: string; title: string; installBaseDir?: string }) {
    const { gameId, title } = params;
    try {
      return await this.serialize(gameId, async () => {
        if (this.isRunning(gameId)) return { ok: true };
        const previous = await downloadsSublevel.get(gogKey(gameId));
        if (previous?.downloader === Downloader.Gog && ["active", "paused", "error"].includes(previous.status ?? "")) {
          await this.startTransfer({ ...previous, status: "active", queued: false, timestamp: Date.now() }, title);
          return { ok: true };
        }
        const installer = await this.selectInstaller(gameId);
        const isMac = installer.os === "mac";
        const baseDir = params.installBaseDir?.trim() || (isMac
          ? await getDownloadsPath()
          : path.join(await CrossOverDetector.getBottlesDirectory(), DEFAULT_BOTTLE_NAME, "drive_c", "Games", "GOG"));
        const record: Download = {
          shop: "gog", objectId: gameId, uri: `gog://${gameId}`,
          folderName: sanitizeGogFolderName(title, gameId), downloadPath: baseDir,
          progress: 0, downloader: Downloader.Gog, bytesDownloaded: 0,
          fileSize: installer.totalSize || installer.files.reduce((total, file) => total + file.size, 0) || null,
          shouldSeed: false, status: "active", queued: false, timestamp: Date.now(),
          extracting: false, automaticallyExtract: false, automaticallyDeleteArchiveFiles: false,
        };
        await this.startTransfer(record, title, installer);
        return { ok: true };
      });
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Erro no download do GOG" };
    }
  }

  public async resumeDownload(record: Download, signal?: AbortSignal) {
    await this.serialize(record.objectId, async () => {
      if (this.isRunning(record.objectId)) return;
      signal?.throwIfAborted();
      const current = await downloadsSublevel.get(gogKey(record.objectId));
      if (current?.timestamp !== record.timestamp ||
          (current.status !== "active" && !(current.status === "paused" && current.queued))) return;
      const game = await gamesSublevel.get(gogKey(record.objectId));
      await this.startTransfer(record, game?.title ?? record.objectId, undefined, signal);
    });
  }

  private async startTransfer(record: Download, title: string, chosen?: GogInstaller, signal?: AbortSignal) {
    const installer = chosen ?? await this.selectInstaller(record.objectId, record.gog, signal);
    signal?.throwIfAborted();
    if (!record.folderName || path.basename(record.folderName) !== record.folderName ||
        record.folderName === "." || record.folderName === "..") {
      throw new Error("Pasta de download GOG inválida.");
    }
    const target = path.join(record.downloadPath, record.folderName);
    const key = gogKey(record.objectId);
    const controller = new AbortController();
    const transfer: Transfer = {
      controller,
      progress: {
        provider: "gog", storeId: record.objectId, title, status: "preparing",
        progress: record.progress, bytesDownloaded: record.bytesDownloaded,
        fileSize: record.fileSize ?? 0, installPath: target,
      },
      done: Promise.resolve(),
    };
    const tracked: Download = {
      ...record,
      status: "active",
      queued: false,
      files: record.gog?.version === installer.version ? record.files : undefined,
      gog: {
        installerId: installer.id, platform: installer.os === "mac" ? "mac" : "windows",
        version: installer.version,
      },
    };
    await downloadsSublevel.put(key, tracked);
    signal?.throwIfAborted();
    this.active.set(record.objectId, transfer);
    transfer.done = this.runTransfer(transfer, tracked, installer, target)
      .catch((error) => logger.error("[GOG Download] Failed to save transfer", error))
      .finally(() => {
        this.active.delete(record.objectId);
        if (controller.signal.aborted) return;
        void import("../download-orchestrator")
          .then(({ DownloadOrchestrator }) => DownloadOrchestrator.continueQueueAfterGogTransfer())
          .catch((error) => logger.error("[GOG Download] Failed to advance download queue", error));
      })
      .then(() => undefined);
    this.emit(transfer, tracked);
  }

  private async runTransfer(transfer: Transfer, record: Download, installer: GogInstaller, target: string) {
    const signal = transfer.controller.signal;
    const key = gogKey(record.objectId);
    const files = [...(record.files ?? [])];
    let lastEmit = 0;
    let lastBytes = record.bytesDownloaded;
    const startedAt = Date.now();
    const snapshot = (status: Download["status"]): Download => {
      const bytesDownloaded = files.reduce((total, part) => total + part.bytesDownloaded, 0);
      const progress = status === "complete" ? 1 : record.fileSize
        ? Math.min(0.99, bytesDownloaded / record.fileSize) : 0;
      return { ...record, files: [...files], bytesDownloaded, progress, status };
    };

    try {
      await fs.mkdir(target, { recursive: true });
      if (!(await fs.lstat(target)).isDirectory()) throw new Error("Pasta de destino GOG inválida.");
      for (const [index, file] of installer.files.entries()) {
        signal.throwIfAborted();
        files[index] = await transferGogPart({
          file, index, existing: files[index], target, signal, resolveDownlink: this.resolveDownlink,
          checkpoint: async (part) => {
            files[index] = part;
            await downloadsSublevel.put(key, snapshot("active"));
          },
          onProgress: (part) => {
          files[index] = part;
          const now = Date.now();
          if (now - lastEmit < 300) return;
          const current = snapshot("active");
          transfer.progress = {
            ...transfer.progress, status: "downloading", progress: current.progress,
            bytesDownloaded: current.bytesDownloaded,
            speedBytesPerSecond: Math.max(0, (current.bytesDownloaded - lastBytes) * 1000 / (now - (lastEmit || startedAt) || 1)),
          };
          lastBytes = current.bytesDownloaded;
          lastEmit = now;
            this.emit(transfer, current);
          },
        });
        await downloadsSublevel.put(key, snapshot("active"));
      }
      signal.throwIfAborted();
      const extension = installer.os === "mac" ? /\.(pkg|dmg|app)$/i : /\.(exe|msi)$/i;
      const candidates = files.filter((file) => extension.test(file.path));
      const installerFile = candidates.length === 1 ? candidates[0].path : undefined;
      const complete = snapshot("complete");
      complete.gog = { ...complete.gog!, installerFile };
      await downloadsSublevel.put(key, complete);
      transfer.progress = { ...transfer.progress, status: "completed", progress: 1, bytesDownloaded: complete.bytesDownloaded };
      this.emit(transfer, complete);
      WindowManager.sendDownloadsUpdated();
      WindowManager.sendToAppWindows("on-library-batch-complete");
      void LocalNotificationManager.createNotification(
        "DOWNLOAD_COMPLETE", `${transfer.progress.title} baixado do GOG`,
        "Download concluído. Instalador salvo na pasta do jogo."
      ).catch(() => {});
    } catch (error) {
      const failed = snapshot(signal.aborted ? "paused" : "error");
      await downloadsSublevel.put(key, failed);
      if (signal.aborted) return;
      logger.error(`[GOG Download] Download failed for ${record.objectId}`, error);
      const message = error instanceof Error ? error.message : "Erro no download do GOG";
      transfer.progress = { ...transfer.progress, status: "error", error: message, message };
      this.emit(transfer, failed);
    }
  }

  private async stop(gameId: string) {
    const transfer = this.active.get(gameId);
    transfer?.controller.abort();
    await transfer?.done;
  }

  public pauseDownload(download: Download, queued = false, status: "paused" | "error" = "paused") {
    return this.serialize(download.objectId, async () => {
      const key = gogKey(download.objectId);
      const current = await downloadsSublevel.get(key);
      if (current?.timestamp !== download.timestamp || current.status === "complete") return current ?? download;
      await this.stop(download.objectId);
      const saved = await downloadsSublevel.get(key) ?? current;
      if (saved.status === "complete") return saved;
      const paused = { ...saved, status, queued, pinnedToHero: false };
      await downloadsSublevel.put(key, paused);
      WindowManager.sendToAppWindows("on-download-progress", null);
      return paused;
    });
  }

  public cancelDownload(gameId: string, deleteFiles = true, expectedTimestamp?: number) {
    return this.serialize(gameId, async () => {
      const key = gogKey(gameId);
      const current = await downloadsSublevel.get(key);
      if (current?.downloader !== Downloader.Gog ||
          (expectedTimestamp !== undefined && current.timestamp !== expectedTimestamp)) return false;
      await this.stop(gameId);
      const record = await downloadsSublevel.get(key);
      if (!record || record.timestamp !== current.timestamp) return false;
      if (deleteFiles) {
        const folder = record.folderName;
        if (folder && path.basename(folder) === folder && folder !== "." && folder !== "..") {
          await fs.rm(path.join(record.downloadPath, folder), { recursive: true, force: true });
        }
        await downloadsSublevel.del(key);
      } else {
        await downloadsSublevel.put(key, { ...record, status: "removed", queued: false, pinnedToHero: false });
      }
      WindowManager.sendToAppWindows("on-download-progress", null);
      WindowManager.sendDownloadsUpdated();
      WindowManager.sendToAppWindows("on-library-batch-complete");
      return true;
    });
  }
}

export const GogDownloadService = new GogDownloadServiceImpl();
