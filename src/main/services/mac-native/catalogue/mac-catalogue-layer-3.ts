import axios from "axios";
import parseTorrent, { toMagnetURI } from "parse-torrent";
import type { MacNativeDownloadOption } from "@types";
import { Downloader } from "@shared";
import { downloadsSublevel, gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { DownloadManager } from "@main/services/download";
import { DownloadOrchestrator } from "@main/services/download-orchestrator";
import { MailRuApi, MediafireApi, MediafireChallengeError } from "@main/services/hosters";
import { getDownloadsPath } from "@main/events/helpers/get-downloads-path";
import { logger } from "@main/services/logger";
import { MacNativeCatalogueServiceLayer2 } from "./mac-catalogue-layer-2";
import { BROWSER_UA } from "./mac-catalogue-shared";

export class MacNativeCatalogueServiceLayer3 extends MacNativeCatalogueServiceLayer2 {
  public static async startDownload(params: {
    objectId: string;
    title: string;
    option: MacNativeDownloadOption;
    downloadPath?: string;
    agentPreparationId?: string;
    fromAgent?: boolean;
    signal?: AbortSignal;
  }): Promise<{
    ok: boolean;
    timestamp?: number;
    error?: string;
    fallbackBrowser?: boolean;
    url?: string;
  }> {
    params.signal?.throwIfAborted();
    const { objectId, title, option } = params;
    const lowerUrl = option.url.toLowerCase();

    // Mega.nz encrypted links require browser/client decryption
    if (lowerUrl.includes("mega.nz/")) {
      return {
        ok: false,
        fallbackBrowser: true,
        url: option.url,
        error: `${option.hoster} requer abertura no navegador.`,
      };
    }

    let uriToDownload = option.url;
    let downloader: Downloader = Downloader.DirectHttp;
    let resolvedFolderName: string | null = null;
    let resolvedFileSize: number | null = null;

    if (option.isTorrent) {
      if (lowerUrl.startsWith("magnet:")) {
        uriToDownload = option.url;
        downloader = Downloader.Torrent;
      } else {
        try {
          const res = await axios.get<ArrayBuffer>(option.url, {
            headers: {
              "User-Agent": BROWSER_UA,
              Referer: option.detailUrl,
            },
            responseType: "arraybuffer",
            timeout: 15000,
          });
          const parsed = await parseTorrent(Buffer.from(res.data));
          uriToDownload = toMagnetURI(parsed);
          downloader = Downloader.Torrent;
        } catch (err) {
          logger.warn("[MacNative] Failed to parse .torrent file:", err);
          return {
            ok: false,
            fallbackBrowser: true,
            url: option.url,
            error: "Não foi possível ler o arquivo .torrent diretamente.",
          };
        }
      }
    } else if (MailRuApi.isMailRuPublicUrl(option.url)) {
      try {
        const resolved = await MailRuApi.resolveDownload(option.url);
        resolvedFolderName = resolved.fileName ?? null;
        resolvedFileSize = resolved.fileSize ?? null;
        uriToDownload = option.url;
        downloader = Downloader.DirectHttp;
      } catch (err) {
        logger.warn("[MacNative] Mail.ru direct resolution failed:", err);
        return {
          ok: false,
          fallbackBrowser: true,
          url: option.url,
          error:
            "Não foi possível obter link direto do Mail.ru para este arquivo. A página foi aberta no navegador.",
        };
      }
    } else if (lowerUrl.includes("mediafire.com/")) {
      try {
        await MediafireApi.getDownloadUrl(option.url);
        downloader = Downloader.Mediafire;
      } catch (err) {
        logger.warn("[MacNative] MediaFire pre-resolution failed:", err);
        if (err instanceof MediafireChallengeError) {
          return {
            ok: false,
            fallbackBrowser: true,
            url: option.url,
            error:
              "O MediaFire exigiu verificação anti-bot (Cloudflare) para este arquivo. A página foi aberta no navegador.",
          };
        }
        return {
          ok: false,
          fallbackBrowser: true,
          url: option.url,
          error:
            "Não foi possível extrair o link direto do MediaFire. A página foi aberta no navegador.",
        };
      }
    } else if (lowerUrl.includes("gofile.io/")) {
      downloader = Downloader.Gofile;
    } else if (lowerUrl.includes("pixeldrain.com/")) {
      downloader = Downloader.PixelDrain;
    } else {
      downloader = Downloader.DirectHttp;
    }

    const gameKey = levelKeys.game("mac_native", objectId);
    const existingGame = await gamesSublevel
      .get(gameKey)
      .catch(() => undefined);
    const catalogItem = await this.getItemByObjectId(objectId);

    if (!existingGame) {
      await gamesSublevel.put(gameKey, {
        title,
        iconUrl: catalogItem?.iconUrl ?? catalogItem?.coverUrl ?? null,
        libraryHeroImageUrl: catalogItem?.coverUrl ?? null,
        logoImageUrl: null,
        objectId,
        shop: "mac_native",
        remoteId: null,
        isDeleted: false,
        playTimeInMilliseconds: 0,
        lastTimePlayed: null,
        platform: "macOS Native",
        addedToLibraryAt: new Date(),
      });
    } else if (existingGame.isDeleted) {
      await gamesSublevel.put(gameKey, { ...existingGame, isDeleted: false });
    }

    const existingAssets = await gamesShopAssetsSublevel
      .get(gameKey)
      .catch(() => undefined);
    if (!existingAssets && catalogItem) {
      await gamesShopAssetsSublevel.put(gameKey, {
        objectId,
        shop: "mac_native",
        title: catalogItem.title,
        iconUrl: catalogItem.iconUrl ?? catalogItem.coverUrl,
        libraryImageUrl: catalogItem.coverUrl ?? catalogItem.iconUrl,
        libraryHeroImageUrl: catalogItem.coverUrl,
        logoImageUrl: null,
        logoPosition: null,
        coverImageUrl: catalogItem.coverUrl,
        downloadSources: catalogItem.sources.map((s) => s.sourceLabel),
        updatedAt: Date.now(),
      });
    }

    const downloadPath = params.downloadPath || (await getDownloadsPath());

    const downloadEntry = {
      agentPreparationId: params.agentPreparationId,
      shop: "mac_native" as const,
      objectId,
      uri: uriToDownload,
      downloader,
      folderName: resolvedFolderName,
      fileSize: resolvedFileSize,
      progress: 0,
      downloadPath,
      status: "active" as const,
      bytesDownloaded: 0,
      queued: true,
      timestamp: Date.now(),
      shouldSeed: false,
      extracting: false,
      automaticallyExtract: !params.agentPreparationId,
      automaticallyDeleteArchiveFiles: false,
    };

    params.signal?.throwIfAborted();
    if (params.agentPreparationId || params.fromAgent) {
      await DownloadOrchestrator.startPreparedDownload(downloadEntry, () => !params.signal?.aborted, undefined,
        params.fromAgent ? { replaceRemoved: true } : undefined);
      const queuedEntry = await downloadsSublevel.get(gameKey);
      if (queuedEntry?.timestamp !== downloadEntry.timestamp ||
          queuedEntry.agentPreparationId !== params.agentPreparationId) {
        return { ok: false, error: "A download already exists for this game" };
      }
      return { ok: true, timestamp: queuedEntry.timestamp };
    }
    await downloadsSublevel.put(gameKey, downloadEntry);

    try {
      await DownloadManager.startDownload(downloadEntry);
      return { ok: true, timestamp: downloadEntry.timestamp };
    } catch (err) {
      logger.error("[MacNative] DownloadManager.startDownload failed:", err);
      await downloadsSublevel.del(gameKey).catch(() => {});
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Falha ao iniciar download Mac Native.",
      };
    }
  }

  public static cleanGameTitleForSearch(rawTitle: string): string {
    return rawTitle
      .replace(/\b(v?\d+(\.\d+)*[a-z0-9_-]*)\b/gi, "")
      .replace(
        /\b(macOS|Mac|OS\s*X|Universal|Apple\s*Silicon|M1|M2|M3|M4|ARM64|x86_64|Native|Appstorrent|TorrentMac|GOG|Steam|Repack|Multi\d+|Build\s*\d+|Deluxe|Ultimate|Edition|Remastered|Director's\s*Cut)\b/gi,
        ""
      )
      .replace(/[[\](){}!@#$%^&*+=<>?|~]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
}
