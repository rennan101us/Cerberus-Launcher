import { Downloader, DownloadError } from "@shared";
import type { Download } from "@types";
import { DatanodesApi, MediafireApi, MailRuApi, PixelDrainApi, FuckingFastApi, VikingFileApi, RootzApi } from "../../../hosters";
import { TorrentService } from "../../../torrent-service";
import { RealDebridClient } from "../../real-debrid";
import { logger } from "../../../logger";
import { levelKeys } from "@main/level";
import { PremiumizeClient } from "../../premiumize";
import { AllDebridClient } from "../../all-debrid";
import { SELECTIVE_TORRENT_METADATA_TIMEOUT_MS } from "../download-manager-types";
import { DownloadManagerLayer11 } from "./dm-layer-11";

export class DownloadManagerLayer12 extends DownloadManagerLayer11 {
  protected static async getDownloadPayload(download: Download) {
    const downloadId = levelKeys.game(download.shop, download.objectId);

    switch (download.downloader) {
      case Downloader.Gofile: {
        const { id, password } = this.parseGofileUri(download.uri);
        if (!id) {
          throw new Error("Invalid gofile URL");
        }

        const { url, headers } = await this.resolveGofileDownload(id, password);
        const payload = {
          action: "start" as const,
          game_id: downloadId,
          url,
          save_path: download.downloadPath,
          allow_multiple_connections: true,
          connections_limit: 8,
        };

        if (headers?.Cookie) {
          return {
            ...payload,
            header: `Cookie: ${headers.Cookie}`,
          };
        }

        return payload;
      }
      case Downloader.PixelDrain: {
        const downloadUrl = await PixelDrainApi.unlock(download.uri);

        return {
          action: "start",
          game_id: downloadId,
          url: downloadUrl,
          save_path: download.downloadPath,
        };
      }
      case Downloader.Datanodes: {
        const downloadUrl = await DatanodesApi.getDownloadUrl(download.uri);
        return {
          action: "start",
          game_id: downloadId,
          url: downloadUrl,
          save_path: download.downloadPath,
        };
      }
      case Downloader.FuckingFast: {
        logger.log(
          `[DownloadManager] Processing FuckingFast download for URI: ${download.uri}`
        );
        try {
          const directUrl = await FuckingFastApi.getDirectLink(download.uri);
          logger.log(`[DownloadManager] FuckingFast direct URL obtained`);
          return this.createDownloadPayload(
            directUrl,
            download.uri,
            downloadId,
            download.downloadPath
          );
        } catch (error) {
          logger.error(
            `[DownloadManager] Error processing FuckingFast download:`,
            error
          );
          throw error;
        }
      }
      case Downloader.Mediafire: {
        const downloadUrl = await MediafireApi.getDownloadUrl(download.uri);
        return {
          action: "start",
          game_id: downloadId,
          url: downloadUrl,
          save_path: download.downloadPath,
        };
      }
      case Downloader.Torrent: {
        const hasSelectedFileIndices =
          Array.isArray(download.fileIndices) &&
          download.fileIndices.length > 0;

        return {
          action: "start",
          game_id: downloadId,
          url: download.uri,
          save_path: download.downloadPath,
          file_indices: hasSelectedFileIndices
            ? download.fileIndices
            : undefined,
          metadata_timeout_ms: hasSelectedFileIndices
            ? SELECTIVE_TORRENT_METADATA_TIMEOUT_MS
            : undefined,
          trackers: download.customTrackers,
        };
      }
      case Downloader.RealDebrid: {
        const downloadUrl = await RealDebridClient.getDownloadUrl(download.uri);
        if (!downloadUrl) throw new Error(DownloadError.NotCachedOnRealDebrid);

        return {
          action: "start",
          game_id: downloadId,
          url: downloadUrl,
          save_path: download.downloadPath,
          allow_multiple_connections: true,
        };
      }
      case Downloader.Premiumize: {
        const downloadUrl = await PremiumizeClient.getDownloadUrl(download.uri);
        if (!downloadUrl) throw new Error(DownloadError.NotCachedOnPremiumize);

        return {
          action: "start",
          game_id: downloadId,
          url: downloadUrl,
          save_path: download.downloadPath,
          allow_multiple_connections: true,
        };
      }
      case Downloader.AllDebrid: {
        const downloadInfo = await AllDebridClient.getDownloadInfo(
          download.uri
        );
        if (!downloadInfo?.url)
          throw new Error(DownloadError.NotCachedOnAllDebrid);

        const filename = downloadInfo.filename
          ? this.sanitizeRelativePath(downloadInfo.filename)
          : undefined;
        return {
          action: "start",
          game_id: downloadId,
          url: downloadInfo.url,
          save_path: download.downloadPath,
          out: filename,
          allow_multiple_connections: true,
        };
      }
      case Downloader.TorBox:
        throw new Error("TorBox folders require the HTTP download manager.");
      case Downloader.Hydra: {
        throw new Error(DownloadError.NotCachedOnHydra);
      }
      case Downloader.VikingFile: {
        logger.log(
          `[DownloadManager] Processing VikingFile download for URI: ${download.uri}`
        );
        const downloadUrl = await VikingFileApi.getDownloadUrl(download.uri);
        return this.createDownloadPayload(
          downloadUrl,
          download.uri,
          downloadId,
          download.downloadPath
        );
      }
      case Downloader.Rootz: {
        const downloadUrl = await RootzApi.getDownloadUrl(download.uri);
        return {
          action: "start",
          game_id: downloadId,
          url: downloadUrl,
          save_path: download.downloadPath,
        };
      }
      case Downloader.DirectHttp: {
        if (MailRuApi.isMailRuPublicUrl(download.uri)) {
          const resolved = await MailRuApi.resolveDownload(download.uri);
          return {
            action: "start",
            game_id: downloadId,
            url: resolved.directUrl,
            save_path: download.downloadPath,
            out: resolved.fileName
              ? this.sanitizeFilename(resolved.fileName)
              : undefined,
          };
        }
        return {
          action: "start",
          game_id: downloadId,
          url: download.uri,
          save_path: download.downloadPath,
        };
      }
      default:
        return undefined;
    }
  }

  protected static async cancelStaleTorrent(downloadId: string) {
    const wasReplacedBySameGame = this.downloadingGameId === downloadId;

    if (!wasReplacedBySameGame) {
      await TorrentService.call("action", {
        action: "cancel",
        game_id: downloadId,
      }).catch((error) => {
        logger.error(
          "[DownloadManager] Failed to cancel stale torrent download",
          error
        );
      });
    }
  }
}
