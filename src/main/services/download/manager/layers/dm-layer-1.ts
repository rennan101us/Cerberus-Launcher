import { Downloader } from "@shared";
import type { Download } from "@types";
import { extractDownloadFilename } from "../../download-filename";
import { RealDebridClient } from "../../real-debrid";
import path from "node:path";
import fs from "node:fs";
import { logger } from "../../../logger";
import { TorBoxBatchDownloader } from "../../torbox-batch-downloader";
import { JsHttpDownloader } from "../../js-http-downloader";
import { type JsBatchState, type PreparedJsDownload } from "../download-manager-types";

export class DownloadManagerLayer1 {
  static async startDownload(_download: Download, _signal?: AbortSignal): Promise<void> {
    throw new Error("DownloadManager.startDownload must be overridden");
  }

  static async handleRuntimeDownloadError(
    _downloadId: string,
    _error: unknown,
    _generation?: number
  ): Promise<void> {
    throw new Error("DownloadManager.handleRuntimeDownloadError must be overridden");
  }

  protected static downloadingGameId: string | null = null;

  protected static jsDownloader: JsHttpDownloader | TorBoxBatchDownloader | null =
    null;

  protected static usingJsDownloader = false;

  protected static usingEpicDownloader = false;

  protected static readonly epicCompletions = new Set<string>();

  protected static isPreparingDownload = false;

  protected static jsBatch: JsBatchState | null = null;

  protected static maxDownloadSpeedBytesPerSecond: number | null = null;

  protected static startGeneration = 0;

  protected static preparationController: AbortController | null = null;

  protected static readonly preparedRealDebridDownloads = new Map<
    string,
    {
      uri: string;
      selection: string;
      resolvedAt: number;
      resolved: Awaited<
        ReturnType<typeof RealDebridClient.getDownloadEntriesWithTorrent>
      >;
    }
  >();

  protected static orphanedDownloadCandidate: {
    downloadKey: string;
    generation: number;
  } | null = null;

  protected static lastDiskSpaceCheck: {
    downloadKey: string;
    timestamp: number;
  } | null = null;

  protected static queueHeldForDiskSpace = false;

  protected static lastQueueRetry = 0;

  protected static readonly queueVerifyAttempts = new Map<
    string,
    { at: number; sig: string }
  >();

  protected static readonly preparedJsDownloads = new Map<
    string,
    PreparedJsDownload
  >();

  protected static readonly PREPARED_JS_DOWNLOAD_TTL_MS = 120_000;

  protected static readonly HOSTER_FILENAME_PROBE_TIMEOUT_MS = 15_000;

  public static hasActiveDownload() {
    return this.downloadingGameId !== null;
  }

  public static hasRunningDownload(downloadId: string): boolean {
    return (
      this.downloadingGameId === downloadId &&
      !this.isPreparingDownload &&
      (!this.usingJsDownloader || this.jsDownloader !== null)
    );
  }

  public static get isJsDownloadActive(): boolean {
    return (
      this.usingJsDownloader &&
      this.jsDownloader !== null &&
      this.downloadingGameId !== null
    );
  }

  public static getActiveDownloadId(): string | null {
    return this.downloadingGameId;
  }

  public static notifyReconnecting(value: boolean): void {
    if (this.usingJsDownloader && this.jsDownloader) {
      this.jsDownloader.setReconnecting(value);
    }
  }

  public static reconnectActiveDownload(): void {
    if (this.usingJsDownloader && this.jsDownloader) {
      this.jsDownloader.reconnect();
    }
  }

  public static isActiveDownloadReconnecting(): boolean {
    return (
      this.usingJsDownloader &&
      this.jsDownloader !== null &&
      this.jsDownloader.getDownloadStatus()?.isReconnecting === true
    );
  }

  protected static extractFilename(
    url: string,
    originalUrl?: string
  ): string | undefined {
    return extractDownloadFilename(url, originalUrl);
  }

  protected static sanitizeFilename(filename: string): string {
    return filename.replaceAll(/[<>:"/\\|?*]/g, "_");
  }

  protected static sanitizeRelativePath(pathValue: string): string {
    return pathValue
      .split(/[\\/]+/)
      .filter((segment) => segment !== "." && segment !== "..")
      .map((segment) => this.sanitizeFilename(segment))
      .filter(Boolean)
      .join("/");
  }

  protected static assertSafeBatchPath(savePath: string, filename: string) {
    const root = path.resolve(savePath);
    const target = path.resolve(root, filename);
    const relative = path.relative(root, target);
    if (
      !relative ||
      relative === ".." ||
      relative.startsWith(".." + path.sep) ||
      path.isAbsolute(relative)
    ) {
      throw new Error("The download file path is outside the selected folder.");
    }

    for (
      let parent = target;
      path.relative(root, parent) !== "";
      parent = path.dirname(parent)
    ) {
      try {
        if (fs.lstatSync(parent).isSymbolicLink()) {
          throw new Error("The download file path contains a symbolic link.");
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }

  protected static resolveFilename(
    resumingFilename: string | undefined,
    originalUrl: string,
    downloadUrl: string
  ): string | undefined {
    if (resumingFilename) return resumingFilename;

    const extracted =
      this.extractFilename(originalUrl, downloadUrl) ||
      this.extractFilename(downloadUrl);

    return extracted ? this.sanitizeFilename(extracted) : undefined;
  }

  protected static buildDownloadOptions(
    url: string,
    savePath: string,
    filename: string | undefined,
    headers?: Record<string, string>
  ) {
    return {
      url,
      savePath,
      filename,
      headers,
    };
  }

  protected static parseGofileUri(uri: string) {
    let normalizedUri = uri.trim();

    if (
      !normalizedUri.startsWith("http://") &&
      !normalizedUri.startsWith("https://")
    ) {
      normalizedUri = `https://${normalizedUri}`;
    }

    try {
      const parsed = new URL(normalizedUri);
      const id = parsed.pathname.split("/").filter(Boolean).pop() || "";
      const password = parsed.searchParams.get("password") || undefined;

      return {
        id,
        password,
      };
    } catch {
      const id =
        normalizedUri.split("?")[0].split("/").filter(Boolean).pop() || "";
      return {
        id,
        password: undefined,
      };
    }
  }

  protected static logResolvedUrl(url: string): void {
    let sanitizedUrl = url;

    try {
      const parsedUrl = new URL(url);
      sanitizedUrl = `${parsedUrl.origin}${parsedUrl.pathname}`;
    } catch {
      sanitizedUrl = url.replace(/[?#].*$/, "");
    }

    logger.log(`[DownloadManager] Resolved URL: ${sanitizedUrl}`);
  }

  protected static createDownloadPayload(
    directUrl: string,
    originalUrl: string,
    downloadId: string,
    savePath: string
  ) {
    const filename =
      this.extractFilename(originalUrl, directUrl) ||
      this.extractFilename(directUrl);
    const sanitizedFilename = filename
      ? this.sanitizeFilename(filename)
      : undefined;

    if (sanitizedFilename) {
      logger.log(`[DownloadManager] Using filename: ${sanitizedFilename}`);
    } else {
      logger.log(
        `[DownloadManager] No filename extracted, downloader will use default`
      );
    }

    return {
      action: "start" as const,
      game_id: downloadId,
      url: directUrl,
      save_path: savePath,
      out: sanitizedFilename,
      allow_multiple_connections: true,
    };
  }

  protected static isHttpDownloader(downloader: Downloader): boolean {
    return downloader !== Downloader.Torrent && downloader !== Downloader.Epic;
  }

  protected static normalizeDownloadSpeedLimit(
    value?: number | null
  ): number | null {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      return null;
    }

    return Math.floor(value);
  }
}
