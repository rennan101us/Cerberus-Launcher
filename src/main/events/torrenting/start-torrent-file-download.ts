import path from "node:path";
import { app } from "electron";
import { registerEvent } from "../register-event";
import type { Download, GameShop } from "@types";
import { Downloader } from "@shared";
import { DownloadManager, WindowManager, logger } from "@main/services";
import { parseTorrentFileToMagnet } from "@main/services/download/torrent-file-helper";
import {
  db,
  downloadsSublevel,
  gamesSublevel,
  levelKeys,
} from "@main/level";
import { getGlobalTrackers, prepareGameEntry } from "@main/helpers";

export interface StartTorrentFileDownloadTarget {
  shop?: GameShop;
  objectId?: string;
  title?: string;
}

const startTorrentFileDownload = async (
  _event: Electron.IpcMainInvokeEvent,
  filePath: string,
  target?: StartTorrentFileDownloadTarget
): Promise<{
  ok: boolean;
  error?: string;
  shop?: GameShop;
  objectId?: string;
  title?: string;
}> => {
  try {
    const trimmedPath = filePath?.trim();
    if (!trimmedPath || !trimmedPath.toLowerCase().endsWith(".torrent")) {
      return { ok: false, error: "Selecione um arquivo .torrent válido." };
    }

    const parsed = await parseTorrentFileToMagnet(trimmedPath);
    const shop: GameShop = target?.shop ?? "custom";
    const objectId = target?.objectId?.trim() || `torrent_${parsed.infoHash}`;
    const gameKey = levelKeys.game(shop, objectId);
    const existingGame = await gamesSublevel.get(gameKey).catch(() => null);
    const title = target?.title?.trim() || existingGame?.title || parsed.name;

    const userPreferences = await db
      .get<string, { downloadsPath?: string | null }>(
        levelKeys.userPreferences,
        { valueEncoding: "json" }
      )
      .catch(() => null);
    const downloadPath =
      userPreferences?.downloadsPath?.trim() ||
      path.join(app.getPath("downloads"), "Cerberus");

    await prepareGameEntry({ gameKey, title, objectId, shop });

    const globalTrackers = await getGlobalTrackers().catch(() => []);
    const mergedUri =
      globalTrackers.length > 0
        ? `${parsed.magnetUri}&${globalTrackers
            .map((tr) => `tr=${encodeURIComponent(tr)}`)
            .join("&")}`
        : parsed.magnetUri;

    const download: Download = {
      shop,
      objectId,
      uri: mergedUri,
      folderName: null,
      downloadPath,
      progress: 0,
      downloader: Downloader.Torrent,
      bytesDownloaded: 0,
      fileSize: null,
      shouldSeed: false,
      status: "active",
      queued: false,
      timestamp: Date.now(),
      extracting: false,
      automaticallyExtract: true,
      automaticallyDeleteArchiveFiles: false,
    };

    await downloadsSublevel.put(gameKey, download);
    WindowManager.sendDownloadsUpdated();
    WindowManager.sendToAppWindows("on-library-batch-complete");

    await DownloadManager.startDownload(download);
    logger.log(
      `[Downloads] Started .torrent file download for ${gameKey} (${title})`
    );

    return { ok: true, shop, objectId, title };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Erro ao iniciar download do .torrent.";
    logger.error("[Downloads] startTorrentFileDownload failed:", err);
    return { ok: false, error: msg };
  }
};

registerEvent("startTorrentFileDownload", startTorrentFileDownload);
