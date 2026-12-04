import { logger } from "../logger";
import { GofileApiLayer3 } from "./gofile/gofile-layer-3";
import { RATE_LIMIT_MESSAGE } from "./gofile/gofile-shared";
export * from "./gofile/gofile-shared";

export class GofileApi extends GofileApiLayer3 {
  protected static async probeAlternateCdn(id: string) {
    const downloadUrl = `${this.alternateCdnBaseUrl}/${encodeURIComponent(id)}`;

    logger.log(`[Gofile] Checking alternate CDN downloader for ${id}`);

    try {
      const response = await this.fetchWithTimeout(
        downloadUrl,
        {
          method: "GET",
          headers: {
            "User-Agent": this.userAgent,
            Accept: "*/*",
            Range: "bytes=0-0",
          },
        },
        this.alternateCdnProbeTimeoutMs
      );

      await response.body?.cancel().catch(() => undefined);

      if (!response.ok) {
        logger.log(
          `[Gofile] Alternate CDN unavailable for ${id}: ${response.status}; falling back to official downloader`
        );
        return null;
      }

      const contentType = (response.headers.get("content-type") ?? "")
        .toLowerCase()
        .trim();
      const looksLikeErrorBody = [
        "text/html",
        "application/xhtml",
        "text/plain",
        "application/json",
      ].some((type) => contentType.includes(type));
      if (looksLikeErrorBody) {
        logger.log(
          `[Gofile] Alternate CDN returned a non-file response for ${id} (${contentType || "no content-type"}); falling back to official downloader`
        );
        return null;
      }

      logger.log(`[Gofile] Using alternate CDN downloader for ${id}`);
      return downloadUrl;
    } catch (error) {
      logger.warn(
        `[Gofile] Alternate CDN check failed for ${id}; falling back to official downloader`,
        error
      );
      return null;
    }
  }

  protected static pruneAlternateCdnProbeCache() {
    const now = Date.now();
    for (const [key, value] of this.alternateCdnProbeCache) {
      if (value.expiresAt <= now) {
        this.alternateCdnProbeCache.delete(key);
      }
    }
  }

  public static async getAlternateCdnDownloadLinkIfAvailable(id: string) {
    const cached = this.alternateCdnProbeCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }

    const result = await this.probeAlternateCdn(id);

    this.alternateCdnProbeCache.set(id, {
      result,
      expiresAt: Date.now() + this.alternateCdnProbeTtlMs,
    });
    this.pruneAlternateCdnProbeCache();

    return result;
  }

  public static async checkDownloadUrl(url: string) {
    const token = await this.authorize();
    const response = await this.fetchWithTimeout(url, {
      method: "HEAD",
      headers: {
        Cookie: `accountToken=${token}`,
      },
    });

    if (response.status === 429) {
      throw new Error(RATE_LIMIT_MESSAGE);
    }

    if (!response.ok) {
      throw new Error(`Failed to validate download URL: ${response.status}`);
    }

    logger.log(`[Gofile] Download URL HEAD check returned ${response.status}`);
    return response;
  }
}
