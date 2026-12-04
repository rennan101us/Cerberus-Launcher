import { getEpicDownloadService } from "../../../epic/download";
import { epicManagedErrorCode } from "../../../epic/legendary-managed-runtime";
import { WindowManager } from "../../../window-manager";
import type { Download } from "@types";
import { GofileApi, DatanodesApi, MediafireApi, PixelDrainApi, FuckingFastApi } from "../../../hosters";
import { logger } from "../../../logger";
import { downloadsSublevel } from "@main/level";
import { getDownloadLayoutStateRecord, setDownloadLayoutQueues } from "../../../download-layout-state";
import { type JsDownloadOptions } from "../download-manager-types";
import { DownloadManagerLayer2 } from "./dm-layer-2";

export class DownloadManagerLayer3 extends DownloadManagerLayer2 {
  static async handleRuntimeDownloadError(
    downloadId: string,
    error: unknown,
    generation = this.startGeneration
  ) {
    const isCurrent = () =>
      this.startGeneration === generation &&
      (!this.downloadingGameId || this.downloadingGameId === downloadId);
    if (!isCurrent()) {
      const message = this.getErrorMessage(error);
      logger.warn(
        `[DownloadManager] Ignoring stale download error for ${downloadId}: ${message}`
      );
      return;
    }

    const message = this.getErrorMessage(error);
    logger.error(
      `[DownloadManager] Download failed for ${downloadId}: ${message}`,
      error
    );

    if (this.usingEpicDownloader)
      await getEpicDownloadService().stop(downloadId);

    if (!isCurrent()) return;

    this.downloadingGameId = null;
    this.isPreparingDownload = false;
    this.usingJsDownloader = false;
    this.usingEpicDownloader = false;
    this.jsDownloader = null;
    this.jsBatch = null;
    WindowManager.mainWindow?.setProgressBar(-1);
    WindowManager.sendToAppWindows("on-download-progress", null);

    try {
      const download = await downloadsSublevel.get(downloadId);
      if (!isCurrent()) return;
      if (download) {
        await downloadsSublevel.put(downloadId, {
          ...download,
          status: "error",
          queued: false,
          pinnedToHero: false,
          extracting: false,
          epic: download.epic
            ? { ...download.epic, error: epicManagedErrorCode(error) }
            : undefined,
        });
        if (!isCurrent()) return;

        const downloads = await downloadsSublevel.values().all();
        if (!isCurrent()) return;
        const layoutState = await getDownloadLayoutStateRecord();
        if (!isCurrent()) return;
        await setDownloadLayoutQueues(
          downloads,
          layoutState.queueOrder.filter((id) => id !== downloadId),
          [
            downloadId,
            ...layoutState.pausedOrder.filter((id) => id !== downloadId),
          ]
        );
      }
    } catch (persistError) {
      logger.error(
        `[DownloadManager] Failed to persist download error for ${downloadId}`,
        persistError
      );
    }

    if (!isCurrent()) return;
    WindowManager.sendToAppWindows("on-show-toast", {
      title: "Erro no download",
      message,
      type: "error",
    });
    WindowManager.sendDownloadsUpdated();
    await this.processNextQueuedDownload();
  }

  protected static takePreparedJsDownload(
    download: Download,
    downloadId: string
  ): JsDownloadOptions | null {
    const prepared = this.preparedJsDownloads.get(downloadId);
    if (!prepared) return null;

    this.preparedJsDownloads.delete(downloadId);

    if (prepared.uri !== download.uri) return null;
    if (Date.now() - prepared.resolvedAt > this.PREPARED_JS_DOWNLOAD_TTL_MS) {
      return null;
    }

    return prepared.options;
  }

  protected static async resolveGofileDownload(
    id: string,
    password?: string
  ): Promise<{
    url: string;
    headers?: Record<string, string>;
  }> {
    try {
      const downloadLink = await GofileApi.getDownloadLink(id, password);
      await GofileApi.checkDownloadUrl(downloadLink);
      const token = await GofileApi.authorize();

      logger.log(
        `[DownloadManager] GoFile download ${id} will use the official downloader`
      );

      return {
        url: downloadLink,
        headers: { Cookie: `accountToken=${token}` },
      };
    } catch (error) {
      logger.warn(
        `[DownloadManager] Official GoFile downloader failed for ${id}; checking alternate CDN`,
        error
      );

      const alternateCdnDownloadLink =
        await GofileApi.getAlternateCdnDownloadLinkIfAvailable(id);

      if (!alternateCdnDownloadLink) {
        throw error;
      }

      logger.log(
        `[DownloadManager] GoFile download ${id} will use alternate CDN`
      );

      return { url: alternateCdnDownloadLink };
    }
  }

  protected static async getGofileDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    const { id, password } = this.parseGofileUri(download.uri);
    if (!id) {
      throw new Error("Invalid gofile URL");
    }

    const { url, headers } = await this.resolveGofileDownload(id, password);

    const filename = this.resolveFilename(resumingFilename, download.uri, url);
    return this.buildDownloadOptions(
      url,
      download.downloadPath,
      filename,
      headers
    );
  }

  protected static async getPixelDrainDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    const downloadUrl = await PixelDrainApi.unlock(download.uri);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      downloadUrl
    );
    return this.buildDownloadOptions(
      downloadUrl,
      download.downloadPath,
      filename
    );
  }

  protected static async getDatanodesDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    const resolved = await DatanodesApi.resolveDownload(download.uri);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      resolved.url
    );
    return this.buildDownloadOptions(
      resolved.url,
      download.downloadPath,
      filename,
      resolved.headers
    );
  }

  protected static async getFuckingFastDownloadOptions(
    download: Download,
    resumingFilename?: string
  ) {
    logger.log(
      `[DownloadManager] Processing FuckingFast download for URI: ${download.uri}`
    );
    const directUrl = await FuckingFastApi.getDirectLink(download.uri);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      directUrl
    );
    return this.buildDownloadOptions(
      directUrl,
      download.downloadPath,
      filename
    );
  }

  protected static async getMediafireDownloadOptions(
    download: Download,
    resumingFilename?: string
  ): Promise<JsDownloadOptions> {
    const downloadUrl = await MediafireApi.getDownloadUrl(download.uri);
    const filename = this.resolveFilename(
      resumingFilename,
      download.uri,
      downloadUrl
    );
    return {
      ...this.buildDownloadOptions(
        downloadUrl,
        download.downloadPath,
        filename,
        {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Referer: "https://www.mediafire.com/",
        }
      ),
      refreshUrl: () =>
        MediafireApi.getDownloadUrl(download.uri, { bypassCache: true }),
    };
  }
}
