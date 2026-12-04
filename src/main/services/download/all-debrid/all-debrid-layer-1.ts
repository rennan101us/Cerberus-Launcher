import axios, { AxiosInstance, InternalAxiosRequestConfig } from "axios";
import parseTorrent from "parse-torrent";
import { appVersion } from "@main/constants";
import { logger } from "@main/services";
import { AllDebridApiResponse, AllDebridUserResponse, AllDebridDelayedResponse, AllDebridMagnet, AllDebridMagnetsPayload, AllDebridMagnetFileNode, AllDebridMagnetFilesItem, AllDebridMagnetFilesPayload, AllDebridFileEntry } from "./all-debrid-shared";

export class AllDebridClientLayer1 {
  protected static instance: AxiosInstance;

  protected static apiToken: string;

  protected static readonly baseURL = "https://api.alldebrid.com/v4";

  protected static readonly agent = `Hydra/${appVersion}`;

  protected static readonly RL_PER_SECOND = 10;

  protected static readonly RL_PER_MINUTE = 500;

  protected static readonly RL_RETRY_MAX = 5;

  protected static readonly RL_RETRY_BASE_MS = 2000;

  protected static requestTimestamps: number[] = [];

  protected static throttleChain: Promise<void> = Promise.resolve();

  protected static readonly DELAYED_POLL_INTERVAL_MS = 5000;

  protected static readonly DELAYED_MAX_ATTEMPTS = 120;

  protected static async applyThrottle(): Promise<void> {
    const now = Date.now();
    this.requestTimestamps = this.requestTimestamps.filter(
      (ts) => now - ts < 60_000
    );

    const oneSecAgo = now - 1_000;
    const inLastSecond = this.requestTimestamps.filter(
      (ts) => ts >= oneSecAgo
    ).length;

    if (inLastSecond >= this.RL_PER_SECOND) {
      const oldest = this.requestTimestamps.find((ts) => ts >= oneSecAgo)!;
      const waitMs = oldest + 1_000 - now + 50;
      await new Promise((r) => setTimeout(r, waitMs));
    }

    if (this.requestTimestamps.length >= this.RL_PER_MINUTE) {
      const waitMs = this.requestTimestamps[0] + 60_000 - Date.now() + 50;
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }

    this.requestTimestamps.push(Date.now());
  }

  protected static throttle(): Promise<void> {
    this.throttleChain = this.throttleChain.then(() => this.applyThrottle());
    return this.throttleChain;
  }

  static authorize(apiToken: string) {
    this.apiToken = apiToken;
    this.instance = axios.create({
      baseURL: this.baseURL,
      headers: {
        Authorization: `Bearer ${apiToken}`,
      },
    });

    this.instance.interceptors.request.use(
      async (config: InternalAxiosRequestConfig) => {
        await this.throttle();
        return config;
      }
    );

    this.instance.interceptors.response.use(undefined, async (error) => {
      const status = error?.response?.status;
      if (status !== 429 && status !== 503) throw error;

      const config = error.config;
      if (!config) throw error;

      const retryCount: number =
        ((config as Record<string, unknown>).__rlRetry as number) ?? 0;
      if (retryCount >= this.RL_RETRY_MAX) {
        logger.error(
          `[AllDebrid] Rate-limit retries exhausted (${this.RL_RETRY_MAX})`
        );
        throw error;
      }

      (config as Record<string, unknown>).__rlRetry = retryCount + 1;
      const delay = this.RL_RETRY_BASE_MS * Math.pow(2, retryCount);
      logger.warn(
        `[AllDebrid] ${status} rate-limited, retry ${retryCount + 1}/${this.RL_RETRY_MAX} in ${delay}ms`
      );
      await new Promise((r) => setTimeout(r, delay));
      return this.instance.request(config);
    });
  }

  protected static getSearchParams(params?: Record<string, string>) {
    return new URLSearchParams({
      apikey: this.apiToken,
      agent: this.agent,
      ...params,
    });
  }

  protected static ensureSuccess<T>(payload: AllDebridApiResponse<T>) {
    if (payload.status === "error") {
      throw new Error(payload.error?.message ?? "AllDebrid API error");
    }
  }

  protected static getMagnetInfoHash(uri: string) {
    try {
      const parsed = parseTorrent(uri);
      if (parsed.infoHash) return parsed.infoHash.toLowerCase();
    } catch {
      // parse-torrent may throw for malformed URIs
    }

    const regex = /xt=urn:btih:([a-z0-9]+)/i;
    const directMatch = regex.exec(uri);
    if (directMatch?.[1]) return directMatch[1].toLowerCase();

    try {
      const decodedMatch = regex.exec(decodeURIComponent(uri));
      if (decodedMatch?.[1]) return decodedMatch[1].toLowerCase();
    } catch {
      // decodeURIComponent may throw for malformed URIs
    }

    return null;
  }

  protected static normalizeMagnets(
    magnets: AllDebridMagnetsPayload
  ): AllDebridMagnet[] {
    if (Array.isArray(magnets)) return magnets;
    if (!magnets || typeof magnets !== "object") return [];
    if ("id" in magnets && "hash" in magnets) {
      return [magnets as AllDebridMagnet];
    }
    return Object.values(magnets);
  }

  protected static normalizeMagnetFiles(
    magnets: AllDebridMagnetFilesPayload
  ): AllDebridMagnetFilesItem[] {
    if (Array.isArray(magnets)) return magnets;
    if (!magnets || typeof magnets !== "object") return [];
    if ("id" in magnets) return [magnets as AllDebridMagnetFilesItem];
    return Object.values(magnets);
  }

  protected static extractFilenameFromLink(link: string) {
    try {
      const parsed = new URL(link);
      const parts = parsed.pathname.split("/").filter(Boolean);
      const last = parts.at(-1);
      return last || "file";
    } catch {
      return "file";
    }
  }

  protected static extractFileEntries(
    files: AllDebridMagnetFileNode[],
    parentPath: string[] = []
  ): AllDebridFileEntry[] {
    const entries: AllDebridFileEntry[] = [];

    for (const node of files) {
      if (node.l) {
        const fileName = node.n || this.extractFilenameFromLink(node.l);
        entries.push({
          link: node.l,
          relativePath: [...parentPath, fileName].join("/"),
          size: typeof node.s === "number" ? node.s : undefined,
        });
      }

      if (node.e?.length) {
        const nextParentPath = node.n ? [...parentPath, node.n] : parentPath;
        entries.push(...this.extractFileEntries(node.e, nextParentPath));
      }
    }

    return entries;
  }

  static async getUser() {
    const response = await this.instance.get<
      AllDebridApiResponse<AllDebridUserResponse>
    >(`/user?${this.getSearchParams().toString()}`);
    this.ensureSuccess(response.data);
    return response.data.data.user;
  }

  protected static async waitForDelayedLink(delayedId: number): Promise<string> {
    for (let attempt = 1; attempt <= this.DELAYED_MAX_ATTEMPTS; attempt++) {
      await new Promise((resolve) =>
        setTimeout(resolve, this.DELAYED_POLL_INTERVAL_MS)
      );

      const response = await this.instance.post<
        AllDebridApiResponse<AllDebridDelayedResponse>
      >(
        `/link/delayed?${this.getSearchParams().toString()}`,
        new URLSearchParams({ id: delayedId.toString() })
      );
      this.ensureSuccess(response.data);

      const { status, link } = response.data.data;

      if (status === 2 && link) {
        return link;
      }

      if (status === 3) {
        throw new Error(
          "[AllDebrid] Delayed link generation failed (status=3)"
        );
      }
    }

    throw new Error(
      `[AllDebrid] Delayed link timed out after ${this.DELAYED_MAX_ATTEMPTS} attempts`
    );
  }
}
