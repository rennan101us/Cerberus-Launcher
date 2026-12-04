import { logger } from "@main/services";
import { AllDebridClientLayer1 } from "./all-debrid/all-debrid-layer-1";
import { AllDebridApiResponse, AllDebridLinkUnlockResponse, AllDebridMagnetUploadResponse, AllDebridMagnetStatusResponse, AllDebridMagnetFilesResponse, AllDebridDownloadInfo, AllDebridDownloadEntry } from "./all-debrid/all-debrid-shared";
export * from "./all-debrid/all-debrid-shared";

export class AllDebridClient extends AllDebridClientLayer1 {
  protected static async unlockLink(link: string) {
    const response = await this.instance.post<
      AllDebridApiResponse<AllDebridLinkUnlockResponse>
    >(
      `/link/unlock?${this.getSearchParams().toString()}`,
      new URLSearchParams({ link })
    );
    this.ensureSuccess(response.data);

    const { link: downloadLink, delayed } = response.data.data;

    if (delayed) {
      const resolvedLink = await this.waitForDelayedLink(delayed);
      return {
        ...response.data.data,
        link: resolvedLink,
      };
    }

    if (!downloadLink) {
      throw new Error(
        "[AllDebrid] /link/unlock returned neither a download link nor a delayed ID"
      );
    }

    return response.data.data;
  }

  protected static async getMagnetStatus(id?: number) {
    const payload = new URLSearchParams({
      agent: this.agent,
      ...(id ? { id: id.toString() } : {}),
    });

    const response = await this.instance.post<
      AllDebridApiResponse<AllDebridMagnetStatusResponse>
    >("https://api.alldebrid.com/v4.1/magnet/status", payload);
    this.ensureSuccess(response.data);
    return this.normalizeMagnets(response.data.data.magnets);
  }

  protected static async getMagnetFiles(id: number) {
    const payload = new URLSearchParams({
      agent: this.agent,
    });
    payload.append("id[]", id.toString());

    const requestMagnetFiles = async (endpoint: string) => {
      const response = await this.instance.post<
        AllDebridApiResponse<AllDebridMagnetFilesResponse>
      >(endpoint, payload);
      this.ensureSuccess(response.data);

      const magnets = this.normalizeMagnetFiles(response.data.data.magnets);
      const [firstMagnet] = magnets;

      if (firstMagnet?.error) {
        logger.warn(
          `[AllDebrid] ${endpoint} returned per-magnet error code=${firstMagnet.error.code} message=${firstMagnet.error.message}`
        );
        return [];
      }

      return this.extractFileEntries(firstMagnet?.files ?? []);
    };

    try {
      return await requestMagnetFiles(
        "https://api.alldebrid.com/v4.1/magnet/files"
      );
    } catch (error) {
      logger.warn(
        `[AllDebrid] /v4.1/magnet/files failed, falling back to /v4/magnet/files`,
        error
      );
      return requestMagnetFiles("https://api.alldebrid.com/v4/magnet/files");
    }
  }

  protected static async addMagnet(magnet: string) {
    const payload = new URLSearchParams({
      agent: this.agent,
    });
    payload.append("magnets[]", magnet);

    const response = await this.instance.post<
      AllDebridApiResponse<AllDebridMagnetUploadResponse>
    >(`/magnet/upload?${this.getSearchParams().toString()}`, payload);
    this.ensureSuccess(response.data);
    return this.normalizeMagnets(response.data.data.magnets);
  }

  protected static async getMagnetId(magnetUri: string) {
    const infoHash = this.getMagnetInfoHash(magnetUri);
    if (!infoHash) {
      logger.warn(`[AllDebrid] Could not extract info hash for magnet`);
      return null;
    }

    const userMagnets = await this.getMagnetStatus();
    const existingMagnet = userMagnets.find(
      (magnet) => magnet.hash.toLowerCase() === infoHash
    );

    if (existingMagnet) return existingMagnet.id;

    const uploadedMagnets = await this.addMagnet(magnetUri);
    return uploadedMagnets[0]?.id ?? null;
  }

  static async getDownloadEntries(
    uri: string
  ): Promise<AllDebridDownloadEntry[] | null> {
    if (!uri.startsWith("magnet:")) {
      const unlockData = await this.unlockLink(uri);
      const decoded = decodeURIComponent(unlockData.link);
      const filename =
        unlockData.filename || this.extractFilenameFromLink(decoded);

      return [
        {
          url: decoded,
          filename,
          size: unlockData.filesize,
          isLocked: false,
        },
      ];
    }

    const magnetId = await this.getMagnetId(uri);
    if (!magnetId) {
      logger.warn(`[AllDebrid] Magnet id resolution failed`);
      return null;
    }

    const magnets = await this.getMagnetStatus(magnetId);
    const [magnetStatus] = magnets;
    const statusCode = magnetStatus?.statusCode;

    if (statusCode !== undefined && statusCode >= 5) {
      logger.error(
        `[AllDebrid] Magnet id=${magnetId} is in error state: ${magnetStatus?.status} (code=${statusCode})`
      );
      return null;
    }

    if (statusCode !== undefined && statusCode !== 4) {
      logger.warn(
        `[AllDebrid] Magnet id=${magnetId} is not ready yet: ${magnetStatus?.status} (code=${statusCode}). Torrent is still processing on AllDebrid servers.`
      );
      return null;
    }

    const links = await this.getMagnetFiles(magnetId);
    if (links.length === 0) {
      logger.warn(
        `[AllDebrid] No downloadable links for magnet id=${magnetId}`
      );
      return null;
    }

    return links.map((file) => ({
      url: file.link,
      filename: file.relativePath,
      size: file.size,
      isLocked: true,
    }));
  }

  static async unlockDownloadLink(link: string) {
    const unlockData = await this.unlockLink(link);
    return decodeURIComponent(unlockData.link);
  }

  static async getDownloadInfo(
    uri: string
  ): Promise<AllDebridDownloadInfo | null> {
    const entries = await this.getDownloadEntries(uri);
    const [firstEntry] = entries ?? [];
    if (!firstEntry) return null;

    const resolvedUrl = firstEntry.isLocked
      ? await this.unlockDownloadLink(firstEntry.url)
      : firstEntry.url;

    return { url: resolvedUrl, filename: firstEntry.filename };
  }

  static async getDownloadUrl(uri: string) {
    const info = await this.getDownloadInfo(uri);
    return info?.url ?? null;
  }

  static async isCached(uri: string) {
    if (!uri.startsWith("magnet:")) return true;

    const infoHash = this.getMagnetInfoHash(uri);
    if (!infoHash) {
      logger.warn(`[AllDebrid] Could not extract info hash for cache check`);
      return false;
    }

    const userMagnets = await this.getMagnetStatus();
    const existing = userMagnets.find((m) => m.hash.toLowerCase() === infoHash);
    return existing?.statusCode === 4;
  }
}
