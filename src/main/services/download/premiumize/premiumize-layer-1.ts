import axios, { AxiosInstance } from "axios";
import parseTorrent from "parse-torrent";
import type { PremiumizeUser } from "@types";
import { logger } from "@main/services";
import { PremiumizeBaseResponse, PremiumizeDirectDlResponse, PremiumizeTransferCreateResponse, PremiumizeTransfer, PremiumizeTransferListResponse, PremiumizeFolderItem, PremiumizeFolderListResponse, PremiumizeZipResponse, PremiumizeCacheCheckResponse } from "./premiumize-shared";

export class PremiumizeClientLayer1 {
  protected static instance: AxiosInstance;

  protected static apiToken: string;

  protected static readonly baseURL = "https://www.premiumize.me/api";

  static authorize(apiToken: string) {
    this.apiToken = apiToken;
    this.instance = axios.create({
      baseURL: this.baseURL,
    });
  }

  protected static getSearchParams(params?: Record<string, string>) {
    return new URLSearchParams({
      apikey: this.apiToken,
      ...params,
    });
  }

  protected static ensureSuccess(payload: PremiumizeBaseResponse) {
    if (payload.status !== "success") {
      throw new Error(
        payload.message ?? payload.error ?? "Premiumize API error"
      );
    }
  }

  protected static getMagnetInfoHash(uri: string) {
    try {
      const parsed = parseTorrent(uri);
      if (parsed.infoHash) return parsed.infoHash;
    } catch {
      // parse-torrent may throw for malformed URIs
    }

    const match = /xt=urn:btih:([a-z0-9]+)/i.exec(uri);
    const candidate = match?.[1];
    if (!candidate) return null;

    return candidate.toLowerCase();
  }

  static async getUser() {
    const response = await this.instance.get<
      PremiumizeBaseResponse & {
        customer_id?: number;
        premium_until?: number;
        space_used?: number;
        limit_used?: number;
      }
    >("/account/info", {
      params: this.getSearchParams(),
    });

    this.ensureSuccess(response.data);

    return {
      customer_id: String(response.data.customer_id ?? ""),
      premium_until: response.data.premium_until ?? 0,
      space_used: response.data.space_used ?? 0,
      limit_used: response.data.limit_used ?? 0,
    } satisfies PremiumizeUser;
  }

  protected static async directDownload(
    uri: string
  ): Promise<PremiumizeDirectDlResponse | null> {
    try {
      const response = await this.instance.post<PremiumizeDirectDlResponse>(
        "/transfer/directdl",
        this.getSearchParams({ src: uri })
      );

      if (response.data.status !== "success") {
        logger.warn(
          `[Premiumize] /transfer/directdl failed: ${response.data.message ?? response.data.error ?? "unknown"}`
        );
        return null;
      }

      return response.data;
    } catch (err) {
      logger.warn(`[Premiumize] /transfer/directdl error:`, err);
      return null;
    }
  }

  protected static async createTransfer(
    src: string,
    folderId?: string
  ): Promise<PremiumizeTransferCreateResponse | null> {
    try {
      const params = this.getSearchParams({ src });
      if (folderId) params.set("folder_id", folderId);

      const response =
        await this.instance.post<PremiumizeTransferCreateResponse>(
          "/transfer/create",
          params
        );

      if (response.data.status !== "success") {
        logger.warn(
          `[Premiumize] /transfer/create failed: ${response.data.message ?? response.data.error ?? "unknown"}`
        );
        return null;
      }

      return response.data;
    } catch (err) {
      logger.warn(`[Premiumize] /transfer/create error:`, err);
      return null;
    }
  }

  protected static async listTransfers(): Promise<PremiumizeTransfer[]> {
    const response = await this.instance.get<PremiumizeTransferListResponse>(
      "/transfer/list",
      { params: this.getSearchParams() }
    );
    this.ensureSuccess(response.data);
    return response.data.transfers ?? [];
  }

  static async clearFinishedTransfers(): Promise<void> {
    const response = await this.instance.post<PremiumizeBaseResponse>(
      "/transfer/clearfinished",
      this.getSearchParams()
    );
    this.ensureSuccess(response.data);
  }

  protected static async listFolder(
    id?: string
  ): Promise<PremiumizeFolderItem[]> {
    const params = this.getSearchParams();
    if (id) params.set("id", id);

    const response = await this.instance.get<PremiumizeFolderListResponse>(
      "/folder/list",
      { params }
    );
    this.ensureSuccess(response.data);
    return response.data.content ?? [];
  }

  protected static async generateZip(
    fileIds: string[],
    folderIds: string[]
  ): Promise<string> {
    const params = this.getSearchParams();
    for (const fid of fileIds) params.append("files[]", fid);
    for (const fid of folderIds) params.append("folders[]", fid);

    const response = await this.instance.post<PremiumizeZipResponse>(
      "/zip/generate",
      params
    );
    this.ensureSuccess(response.data);

    if (!response.data.location) {
      throw new Error("[Premiumize] /zip/generate did not return a location");
    }

    return response.data.location;
  }

  static async isCached(uri: string) {
    let item = uri;
    if (uri.startsWith("magnet:")) {
      const infoHash = this.getMagnetInfoHash(uri);
      if (!infoHash) {
        logger.warn(`[Premiumize] Could not extract info hash for cache check`);
        return false;
      }
      item = infoHash;
    }

    const response = await this.instance.get<PremiumizeCacheCheckResponse>(
      "/cache/check",
      {
        params: this.getSearchParams({ "items[]": item }),
      }
    );
    this.ensureSuccess(response.data);

    const [cached] = response.data.response ?? [];
    return Boolean(cached);
  }

  protected static readonly TRANSFER_POLL_INTERVAL_MS = 5000;

  protected static readonly TRANSFER_MAX_ATTEMPTS = 360;

  protected static async waitForTransfer(
    transferId: string
  ): Promise<PremiumizeTransfer> {
    for (let attempt = 1; attempt <= this.TRANSFER_MAX_ATTEMPTS; attempt++) {
      const transfers = await this.listTransfers();
      const transfer = transfers.find((t) => t.id === transferId);

      if (!transfer) {
        return {
          id: transferId,
          name: "",
          status: "finished",
          progress: 1,
        };
      }

      const status = transfer.status.toLowerCase();

      if (status === "finished" || status === "seeding") {
        return transfer;
      }

      if (status === "error" || status === "banned" || status === "timeout") {
        throw new Error(
          `[Premiumize] Transfer failed: ${transfer.message ?? transfer.status}`
        );
      }

      await new Promise((resolve) =>
        setTimeout(resolve, this.TRANSFER_POLL_INTERVAL_MS)
      );
    }

    throw new Error(
      `[Premiumize] Transfer ${transferId} timed out after ${this.TRANSFER_MAX_ATTEMPTS} attempts`
    );
  }

  protected static extractSingleLink(
    directDl: PremiumizeDirectDlResponse | null
  ): string | null {
    const content = directDl?.content ?? [];
    if (content.length === 1 && content[0].link) {
      return decodeURIComponent(content[0].link);
    }
    return null;
  }
}
