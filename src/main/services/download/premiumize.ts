import { DownloadError } from "@shared";
import { logger } from "@main/services";
import { PremiumizeClientLayer1 } from "./premiumize/premiumize-layer-1";
import { PremiumizeTransfer } from "./premiumize/premiumize-shared";
export * from "./premiumize/premiumize-shared";

export class PremiumizeClient extends PremiumizeClientLayer1 {
  static async getDownloadUrl(uri: string): Promise<string | null> {
    const directDl = await this.directDownload(uri);
    const content = directDl?.content ?? [];

    const singleLink = this.extractSingleLink(directDl);
    if (singleLink) return singleLink;

    if (content.length > 1) return this.resolveMultiFileAsZip(uri);

    if (uri.startsWith("magnet:")) {
      const startedTransfer = await this.startTransferInBackground(uri);
      if (startedTransfer) {
        throw new Error(DownloadError.PremiumizeTransferStarted);
      }

      logger.warn(
        `[Premiumize] Magnet could not be resolved via direct download`
      );
      return null;
    }

    if (uri.startsWith("http")) {
      return this.resolveViaTransfer(uri);
    }

    logger.warn(`[Premiumize] Could not resolve download URL`);
    return null;
  }

  protected static async resolveMultiFileAsZip(
    uri: string
  ): Promise<string | null> {
    const transfer = await this.ensureTransferCompleted(uri);
    if (!transfer) return null;

    return this.zipTransferContents(transfer);
  }

  protected static async resolveViaTransfer(uri: string): Promise<string | null> {
    const transfer = await this.ensureTransferCompleted(uri);

    const retryDl = await this.directDownload(uri);
    const retryContent = retryDl?.content ?? [];

    const singleLink = this.extractSingleLink(retryDl);
    if (singleLink) return singleLink;

    if (retryContent.length > 1 && transfer) {
      return this.zipTransferContents(transfer);
    }

    if (transfer) return this.zipTransferContents(transfer);

    return this.resolveFromRootFolder(uri);
  }

  protected static async ensureTransferCompleted(
    uri: string
  ): Promise<PremiumizeTransfer | null> {
    const created = await this.createTransfer(uri);

    if (created?.id) {
      try {
        return await this.waitForTransfer(created.id);
      } catch (err) {
        logger.error(
          `[Premiumize] waitForTransfer failed for id=${created.id}:`,
          err
        );
      }
    }

    return this.findExistingTransfer(uri);
  }

  protected static async findExistingTransfer(
    uri: string
  ): Promise<PremiumizeTransfer | null> {
    try {
      const infoHash = uri.startsWith("magnet:")
        ? this.getMagnetInfoHash(uri)
        : null;

      const transfers = await this.listTransfers();

      const match = transfers.find((t) => {
        if (t.src === uri) return true;
        if (infoHash && t.src?.toLowerCase().includes(infoHash)) return true;
        return false;
      });

      if (!match) return null;

      const status = match.status.toLowerCase();
      if (status === "finished" || status === "seeding") {
        return match;
      }

      if (status === "error" || status === "banned" || status === "timeout") {
        logger.error(
          `[Premiumize] Existing transfer is in error state: ${match.message ?? match.status}`
        );
        return null;
      }

      return await this.waitForTransfer(match.id);
    } catch (err) {
      logger.error(`[Premiumize] findExistingTransfer failed:`, err);
      return null;
    }
  }

  protected static async hasRunnableTransfer(uri: string): Promise<boolean> {
    try {
      const infoHash = uri.startsWith("magnet:")
        ? this.getMagnetInfoHash(uri)
        : null;
      const transfers = await this.listTransfers();
      const match = transfers.find((t) => {
        if (t.src === uri) return true;
        if (infoHash && t.src?.toLowerCase().includes(infoHash)) return true;
        return false;
      });
      if (!match) return false;

      const status = match.status.toLowerCase();
      return !["error", "banned", "timeout"].includes(status);
    } catch (err) {
      logger.warn(`[Premiumize] hasRunnableTransfer failed:`, err);
      return false;
    }
  }

  protected static async startTransferInBackground(
    uri: string
  ): Promise<boolean> {
    const created = await this.createTransfer(uri);
    if (created?.id) {
      logger.log(
        `[Premiumize] Transfer started in background (id=${created.id}). User should retry download later.`
      );
      return true;
    }

    const hasExistingTransfer = await this.hasRunnableTransfer(uri);
    if (hasExistingTransfer) {
      logger.log(
        `[Premiumize] Existing transfer found. User should retry download later.`
      );
      return true;
    }

    return false;
  }

  protected static async resolveFromRootFolder(
    uri: string
  ): Promise<string | null> {
    try {
      const infoHash = uri.startsWith("magnet:")
        ? this.getMagnetInfoHash(uri)
        : null;
      if (!infoHash) return null;

      const rootItems = await this.listFolder();

      const magnetDn = this.extractDisplayName(uri);
      const folder = rootItems.find(
        (item) =>
          item.type === "folder" &&
          magnetDn &&
          item.name.toLowerCase().includes(magnetDn.toLowerCase())
      );

      if (folder) return this.generateZip([], [folder.id]);

      const file = rootItems.find(
        (item) =>
          item.type === "file" &&
          item.link &&
          magnetDn &&
          item.name.toLowerCase().includes(magnetDn.toLowerCase())
      );

      if (file?.link) return decodeURIComponent(file.link);

      logger.warn(`[Premiumize] Could not find content in root folder`);
      return null;
    } catch (err) {
      logger.error(`[Premiumize] resolveFromRootFolder failed:`, err);
      return null;
    }
  }

  protected static extractDisplayName(uri: string): string | null {
    const match = /[?&]dn=([^&]+)/i.exec(uri);
    if (!match?.[1]) return null;
    try {
      return decodeURIComponent(match[1]).replace(/\+/g, " ");
    } catch {
      return match[1].replace(/\+/g, " ");
    }
  }

  protected static async zipTransferContents(
    transfer: PremiumizeTransfer
  ): Promise<string | null> {
    try {
      if (transfer.folder_id) {
        return await this.generateZip([], [transfer.folder_id]);
      }

      if (transfer.file_id) {
        return await this.generateZip([transfer.file_id], []);
      }

      logger.warn(
        `[Premiumize] Transfer ${transfer.id} has no folder_id or file_id`
      );
      return null;
    } catch (err) {
      logger.error(`[Premiumize] Zip generation failed:`, err);
      return null;
    }
  }
}
