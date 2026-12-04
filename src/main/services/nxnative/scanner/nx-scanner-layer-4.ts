import path from "node:path";
import type { Download, NxPortedGame, NxRomGame, SwitchGeneration } from "@types";
import { Downloader } from "@shared";
import { downloadsSublevel } from "@main/level";
import { NxScannerServiceLayer3 } from "./nx-scanner-layer-3";
import { ACTIVE_OR_USER_DOWNLOAD_STATES } from "./nx-scanner-shared";

export class NxScannerServiceLayer4 extends NxScannerServiceLayer3 {
  protected static async syncUnportedDownloadRecord(
    gameKey: string,
    shop: SwitchGeneration,
    objectId: string,
    rom: NxRomGame | null,
    macApp: NxPortedGame | null
  ): Promise<void> {
    if (!rom) return;

    let existingDownload: Download | undefined;
    try {
      existingDownload = await downloadsSublevel.get(gameKey);
    } catch {
      existingDownload = undefined;
    }

    if (
      existingDownload &&
      (existingDownload.queued ||
        existingDownload.extracting ||
        ACTIVE_OR_USER_DOWNLOAD_STATES.has(existingDownload.status ?? ""))
    ) {
      return;
    }

    if (macApp) {
      // Keep any existing download history row intact once ported (step becomes "play"),
      // rather than fabricating a synthetic download for an already-ported title.
      return;
    }

    if (
      existingDownload?.status === "complete" &&
      existingDownload.downloader === Downloader.Torrent
    ) {
      return;
    }

    const downloadPath = rom.isDumpFolder
      ? path.dirname(rom.folderPath)
      : path.dirname(rom.baseFilePath);
    const folderName = rom.isDumpFolder
      ? path.basename(rom.folderPath)
      : path.basename(rom.baseFilePath);

    await downloadsSublevel.put(gameKey, {
      shop,
      objectId,
      uri: rom.baseFilePath,
      folderName,
      downloadPath,
      progress: 1,
      downloader: existingDownload?.downloader ?? Downloader.DirectHttp,
      bytesDownloaded: rom.totalSizeBytes,
      fileSize: rom.totalSizeBytes,
      shouldSeed: false,
      status: "complete",
      queued: false,
      pinnedToHero: false,
      timestamp: existingDownload?.timestamp ?? Date.now(),
      extracting: false,
      automaticallyExtract: false,
      automaticallyDeleteArchiveFiles: false,
    });
  }
}
