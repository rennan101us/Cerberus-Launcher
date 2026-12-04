import crypto from "node:crypto";
import fs from "node:fs/promises";
import { logger } from "../../logger";
import { GofileUnexpectedResponseError } from "../gofile-errors";
import { GofileApiLayer1 } from "./gofile-layer-1";
import { GofileAccountsReponse, GofileGuestTokenCache, RATE_LIMIT_MESSAGE } from "./gofile-shared";

export class GofileApiLayer2 extends GofileApiLayer1 {
  protected static async getWebsiteTokenSecret() {
    if (this.websiteTokenSecret) {
      return this.websiteTokenSecret;
    }

    if (this.websiteTokenSecretPromise) {
      return this.websiteTokenSecretPromise;
    }

    this.websiteTokenSecretPromise = (async () => {
      const discoveredUrl = await this.discoverWebsiteTokenScriptUrl();
      const urls = [
        ...new Set(
          discoveredUrl
            ? [discoveredUrl, ...this.websiteTokenScriptUrls]
            : this.websiteTokenScriptUrls
        ),
      ];

      let lastError: unknown;

      for (const url of urls) {
        try {
          const secret = this.extractWebsiteTokenSecret(
            await this.fetchWebsiteTokenScript(url)
          );
          logger.log(`[Gofile] Loaded website token secret from ${url}`);
          return secret;
        } catch (error) {
          lastError = error;
          logger.warn(`[Gofile] Failed to load WT script from ${url}`, error);
        }
      }

      throw lastError instanceof Error
        ? lastError
        : new Error("Failed to load Gofile WT script");
    })()
      .then((secret) => {
        this.websiteTokenSecret = secret;
        return secret;
      })
      .finally(() => {
        this.websiteTokenSecretPromise = undefined;
      });

    return this.websiteTokenSecretPromise;
  }

  protected static async generateWebsiteToken(accountToken: string) {
    const websiteTokenSecret = await this.getWebsiteTokenSecret();
    const timeSlot = Math.floor(Date.now() / 1000 / 14400);
    const raw = `${this.userAgent}::${this.language}::${accountToken}::${timeSlot}::${websiteTokenSecret}`;
    return crypto.createHash("sha256").update(raw).digest("hex");
  }

  protected static hashPassword(password: string) {
    const trimmed = password.trim();
    if (/^[a-f0-9]{64}$/i.test(trimmed)) {
      return trimmed.toLowerCase();
    }

    return crypto.createHash("sha256").update(trimmed).digest("hex");
  }

  protected static getBaseHeaders(accountToken?: string) {
    const headers: Record<string, string> = {
      "User-Agent": this.userAgent,
      "Accept-Encoding": "gzip",
      Accept: "application/json",
      Connection: "keep-alive",
      Origin: "https://gofile.io",
      Referer: "https://gofile.io/",
    };

    if (accountToken) {
      headers.Authorization = `Bearer ${accountToken}`;
    }

    return headers;
  }

  protected static async loadCachedGuestToken() {
    try {
      const text = await fs.readFile(this.cachePath, "utf-8");
      const parsed = JSON.parse(text) as Partial<GofileGuestTokenCache>;
      const token = parsed.token?.trim();

      if (!token) {
        return undefined;
      }

      logger.log("[Gofile] Loaded cached guest token");
      return token;
    } catch {
      return undefined;
    }
  }

  protected static async persistGuestToken(token: string) {
    const payload: GofileGuestTokenCache = {
      version: this.cacheVersion,
      token,
      createdAt: Date.now(),
    };

    try {
      await fs.writeFile(
        this.cachePath,
        `${JSON.stringify(payload, null, 2)}\n`
      );
      logger.log("[Gofile] Persisted guest token cache");
    } catch (error) {
      logger.warn("[Gofile] Failed to persist guest token cache", error);
    }
  }

  protected static async createGuestToken() {
    const requestHeaders = {
      ...this.getBaseHeaders(),
      "X-Website-Token": await this.generateWebsiteToken(""),
      "X-BL": this.language,
    };

    logger.log("[Gofile] Creating guest token");

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await this.fetchWithTimeout(
        "https://api.gofile.io/accounts",
        {
          method: "POST",
          headers: requestHeaders,
        }
      );

      const payload = await this.readJsonPayload<{
        status?: string;
        data?: GofileAccountsReponse;
      }>(response, "Account creation");

      if (payload?.status === "ok" && payload.data?.token) {
        logger.log("[Gofile] Guest token created");
        await this.persistGuestToken(payload.data.token);
        return payload.data.token;
      }

      const isRateLimited =
        payload?.status === "error-rateLimit" || response.status === 429;

      if (
        attempt < 2 &&
        (isRateLimited || this.isRetryableStatus(response.status))
      ) {
        await this.sleep(2 ** attempt * 1000);
        continue;
      }

      if (isRateLimited) {
        throw new Error(RATE_LIMIT_MESSAGE);
      }

      if (!payload) {
        throw new GofileUnexpectedResponseError(response.status);
      }

      throw new Error(
        `Account creation failed: ${payload.status ?? response.status}`
      );
    }

    throw new Error("Account creation failed after all retries");
  }

  public static async authorize(forceRefresh = false) {
    const configuredToken = this.configuredToken;
    if (configuredToken) {
      if (this.token !== configuredToken) {
        logger.log("[Gofile] Using configured account token");
      }

      this.token = configuredToken;
      return configuredToken;
    }

    if (!forceRefresh && this.token) {
      return this.token;
    }

    if (!forceRefresh && this.authorizePromise) {
      return this.authorizePromise;
    }

    this.authorizePromise = (async () => {
      if (!forceRefresh) {
        const cachedToken = await this.loadCachedGuestToken();
        if (cachedToken) {
          this.token = cachedToken;
          return cachedToken;
        }
      }

      const token = await this.createGuestToken();
      this.token = token;
      return token;
    })().finally(() => {
      this.authorizePromise = undefined;
    });

    return this.authorizePromise;
  }

  public static initialize() {
    logger.log("[Gofile] Initializing guest token");

    this.authorize().catch((error) => {
      logger.error("[Gofile] Failed to initialize guest token", error);
    });
  }

  protected static statusToMessage(status: string, context: string) {
    switch (status) {
      case "error-notFound":
        return `Content not found: ${context}`;
      case "error-notPremium":
        return "Gofile denied access with error-notPremium for this request/content.";
      case "error-passwordRequired":
        return `Content ${context} requires a password.`;
      case "error-passwordWrong":
        return `Password is incorrect for content ${context}.`;
      case "error-wrongToken":
      case "error-notAuthenticated":
        return "The Gofile token is invalid or expired.";
      default:
        return `Gofile API returned ${status} for ${context}.`;
    }
  }
}
