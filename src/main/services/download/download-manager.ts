import { Downloader, DownloadError } from "@shared";
import type { Download } from "@types";
import { setTimeout as sleep } from "node:timers/promises";
import { logger } from "../logger";
import { levelKeys } from "@main/level";
import { DEFAULT_DOWNLOAD_USER_AGENT } from "./js-http-downloader";
import { isRetryableHttpStatus } from "./js-http-downloader-helpers";
import { describeErrorCause } from "@main/helpers/download-error-handler";
import { PREFLIGHT_MAX_ATTEMPTS, PREFLIGHT_RETRY_DELAY_MS, PREFLIGHT_TIMEOUT_MS } from "./manager/download-manager-types";
import { DownloadManagerLayer17 } from "./manager/layers/dm-layer-17";
export * from "./manager/layers/dm-shared";

export class DownloadManager extends DownloadManagerLayer17 {
  protected static async runPreflightAttempt(
    url: string,
    headers: Record<string, string>,
    attempt: number,
    maxAttempts: number,
    signal?: AbortSignal
  ): Promise<"done" | "retry"> {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      PREFLIGHT_TIMEOUT_MS
    );

    try {
      const response = await fetch(url, {
        method: "GET",
        headers,
        signal: signal
          ? AbortSignal.any([signal, controller.signal])
          : controller.signal,
      });
      const contentType = response.headers.get("content-type") ?? "unknown";
      const contentLength = response.headers.get("content-length") ?? "unknown";

      logger.log(
        `[DownloadManager] Preflight response status=${response.status} content-type=${contentType} content-length=${contentLength}`
      );

      await response.body?.cancel().catch(() => undefined);

      if (response.status === 416) {
        logger.log(
          "[DownloadManager] Preflight range was rejected but the link resolved; allowing the download to start"
        );
        return "done";
      }

      if (isRetryableHttpStatus(response.status)) {
        if (attempt < maxAttempts) {
          logger.log(
            `[DownloadManager] Preflight got transient HTTP ${response.status}; retrying (${attempt}/${maxAttempts})`
          );
          return "retry";
        }

        logger.warn(
          `[DownloadManager] Preflight still HTTP ${response.status} after ${maxAttempts} attempts; allowing the download to start and retry`
        );
        return "done";
      }

      if (response.status >= 400) {
        throw new Error(
          `The download link is not available (HTTP ${response.status}).`
        );
      }

      if (
        contentType.includes("text/html") ||
        contentType.includes("application/xhtml")
      ) {
        throw new Error(DownloadError.DownloadLinkReturnedWebPage);
      }

      return "done";
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error("Download URL validation timed out");
      }

      logger.error(
        `[DownloadManager] Preflight request failed: ${describeErrorCause(error)}`
      );

      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  protected static async validatePreflightAttempt(
    url: string,
    headers: Record<string, string>,
    signal?: AbortSignal,
    attempt = 1
  ): Promise<void> {
    const verdict = await this.runPreflightAttempt(
      url,
      headers,
      attempt,
      PREFLIGHT_MAX_ATTEMPTS,
      signal
    );
    if (verdict === "done") return;
    await sleep(PREFLIGHT_RETRY_DELAY_MS * attempt, undefined, { signal });
    if (attempt < PREFLIGHT_MAX_ATTEMPTS)
      await this.validatePreflightAttempt(url, headers, signal, attempt + 1);
  }

  protected static buildPreflightHeaders(
    base?: Record<string, string>
  ): Record<string, string> {
    const headers: Record<string, string> = { ...base };

    const hasUserAgentHeader = Object.keys(headers).some(
      (key) => key.toLowerCase() === "user-agent"
    );
    if (!hasUserAgentHeader) {
      headers["User-Agent"] = DEFAULT_DOWNLOAD_USER_AGENT;
    }

    const hasAcceptEncoding = Object.keys(headers).some(
      (key) => key.toLowerCase() === "accept-encoding"
    );
    if (!hasAcceptEncoding) {
      headers["Accept-Encoding"] = "identity";
    }

    const hasRange = Object.keys(headers).some(
      (key) => key.toLowerCase() === "range"
    );
    if (!hasRange) {
      headers["Range"] = "bytes=0-0";
    }

    return headers;
  }

  protected static async validateJsDownloadResponse(
    options: {
      url: string;
      headers?: Record<string, string>;
    },
    signal?: AbortSignal
  ) {
    await this.validatePreflightAttempt(
      options.url,
      this.buildPreflightHeaders(options.headers),
      signal
    );
  }

  protected static prunePreparedJsDownloads() {
    for (const [key, prepared] of this.preparedJsDownloads) {
      if (Date.now() - prepared.resolvedAt > this.PREPARED_JS_DOWNLOAD_TTL_MS) {
        this.preparedJsDownloads.delete(key);
      }
    }
  }

  static async validateDownloadUrl(
    download: Download,
    signal?: AbortSignal
  ): Promise<void> {
    signal?.throwIfAborted();
    if (!this.isHttpDownloader(download.downloader)) return;

    const downloadId = levelKeys.game(download.shop, download.objectId);
    this.preparedJsDownloads.delete(downloadId);

    const options =
      download.downloader === Downloader.TorBox
        ? await this.getTorBoxDownloadOptions(download)
        : await this.getJsDownloadOptions(download);
    if (!options) {
      throw new Error("Failed to validate download URL");
    }

    if (
      "totalSize" in options &&
      typeof options.totalSize === "number" &&
      options.totalSize > 0
    ) {
      download.fileSize = options.totalSize;
      download.selectedFilesSize = options.totalSize;
    }

    const skipDestructivePreflight =
      (download.downloader === Downloader.TorBox &&
        download.files?.[0]?.size === 0) ||
      download.downloader === Downloader.FileKeeper ||
      download.downloader === Downloader.Datanodes ||
      download.downloader === Downloader.VikingFile;

    signal?.throwIfAborted();
    if (!skipDestructivePreflight) {
      await this.validateJsDownloadResponse(options, signal);
    }
    signal?.throwIfAborted();

    this.prunePreparedJsDownloads();
    this.preparedJsDownloads.set(downloadId, {
      uri: download.uri,
      resolvedAt: Date.now(),
      options,
    });
  }
}
