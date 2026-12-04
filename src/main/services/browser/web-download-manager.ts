import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { app, shell, type DownloadItem, type Session } from "electron";
import { db, levelKeys } from "@main/level";
import { logger } from "@main/services/logger";
import type { UserPreferences } from "@types";

export type WebDownloadStatus =
  | "downloading"
  | "paused"
  | "completed"
  | "cancelled"
  | "interrupted";

export interface WebDownloadEntry {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  receivedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  status: WebDownloadStatus;
  startedAt: number;
  completedAt: number | null;
}

class WebDownloadManagerImpl {
  private readonly entries = new Map<string, WebDownloadEntry>();
  private readonly activeItems = new Map<string, DownloadItem>();
  private readonly attachedSessions = new WeakSet<Session>();
  private onUpdate?: (entries: WebDownloadEntry[]) => void;
  private onNewDownload?: (entry: WebDownloadEntry) => void;

  public setListeners(listeners: {
    onUpdate: (entries: WebDownloadEntry[]) => void;
    onNewDownload?: (entry: WebDownloadEntry) => void;
  }) {
    this.onUpdate = listeners.onUpdate;
    this.onNewDownload = listeners.onNewDownload;
  }

  public attachToSession(targetSession: Session): void {
    if (this.attachedSessions.has(targetSession)) return;
    this.attachedSessions.add(targetSession);

    targetSession.on("will-download", (_event, item) => {
      void this.handleWillDownload(item);
    });
  }

  private async resolveDownloadsDir(): Promise<string> {
    try {
      const prefs = await db.get<string, UserPreferences | null>(
        levelKeys.userPreferences,
        { valueEncoding: "json" }
      );
      if (prefs?.downloadsPath) {
        const webDir = path.join(prefs.downloadsPath, "Web");
        fs.mkdirSync(webDir, { recursive: true });
        return webDir;
      }
    } catch {
      // Fallback to OS downloads directory
    }
    return app.getPath("downloads");
  }

  private uniqueFilePath(dir: string, filename: string): string {
    const safeName = filename.replace(/[/\\?%*:|"<>]/g, "_") || "download";
    const parsed = path.parse(safeName);
    let candidate = path.join(dir, safeName);
    let counter = 1;
    while (fs.existsSync(candidate)) {
      candidate = path.join(dir, `${parsed.name} (${counter})${parsed.ext}`);
      counter += 1;
    }
    return candidate;
  }

  private async handleWillDownload(item: DownloadItem): Promise<void> {
    const id = crypto.randomUUID();
    const downloadsDir = await this.resolveDownloadsDir();
    const savePath = this.uniqueFilePath(downloadsDir, item.getFilename());

    item.setSavePath(savePath);

    const entry: WebDownloadEntry = {
      id,
      filename: path.basename(savePath),
      url: item.getURL(),
      savePath,
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      speedBytesPerSec: 0,
      status: "downloading",
      startedAt: Date.now(),
      completedAt: null,
    };

    this.entries.set(id, entry);
    this.activeItems.set(id, item);
    this.emitUpdate();
    this.onNewDownload?.(entry);

    let lastBytes = 0;
    let lastTick = Date.now();

    item.on("updated", (_ev, state) => {
      const now = Date.now();
      const received = item.getReceivedBytes();
      const elapsedSec = Math.max((now - lastTick) / 1000, 0.1);
      const speed = Math.max(0, Math.round((received - lastBytes) / elapsedSec));

      if (now - lastTick >= 400) {
        lastBytes = received;
        lastTick = now;
        entry.speedBytesPerSec = speed;
      }

      entry.receivedBytes = received;
      entry.totalBytes = item.getTotalBytes();
      if (state === "interrupted") {
        entry.status = "interrupted";
      } else {
        entry.status = item.isPaused() ? "paused" : "downloading";
      }
      this.emitUpdate();
    });

    item.once("done", (_ev, state) => {
      this.activeItems.delete(id);
      entry.receivedBytes = item.getReceivedBytes();
      entry.totalBytes = item.getTotalBytes() || entry.receivedBytes;
      entry.speedBytesPerSec = 0;
      entry.completedAt = Date.now();

      if (state === "completed") {
        entry.status = "completed";
      } else if (state === "cancelled") {
        entry.status = "cancelled";
      } else {
        entry.status = "interrupted";
      }
      logger.info("[WebDownloadManager] Download finished", {
        filename: entry.filename,
        state,
      });
      this.emitUpdate();
    });
  }

  public list(): WebDownloadEntry[] {
    return Array.from(this.entries.values()).sort(
      (a, b) => b.startedAt - a.startedAt
    );
  }

  public pause(id: string): void {
    const item = this.activeItems.get(id);
    if (item && !item.isPaused()) {
      item.pause();
      const entry = this.entries.get(id);
      if (entry) {
        entry.status = "paused";
        entry.speedBytesPerSec = 0;
        this.emitUpdate();
      }
    }
  }

  public resume(id: string): void {
    const item = this.activeItems.get(id);
    if (item && item.canResume()) {
      item.resume();
      const entry = this.entries.get(id);
      if (entry) {
        entry.status = "downloading";
        this.emitUpdate();
      }
    }
  }

  public cancel(id: string): void {
    const item = this.activeItems.get(id);
    if (item) {
      item.cancel();
    }
  }

  public remove(id: string): void {
    this.cancel(id);
    this.entries.delete(id);
    this.activeItems.delete(id);
    this.emitUpdate();
  }

  public async openFile(id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (entry && fs.existsSync(entry.savePath)) {
      await shell.openPath(entry.savePath);
    }
  }

  public showInFolder(id: string): void {
    const entry = this.entries.get(id);
    if (entry && fs.existsSync(entry.savePath)) {
      shell.showItemInFolder(entry.savePath);
    }
  }

  private emitUpdate(): void {
    this.onUpdate?.(this.list());
  }
}

export const WebDownloadManager = new WebDownloadManagerImpl();
