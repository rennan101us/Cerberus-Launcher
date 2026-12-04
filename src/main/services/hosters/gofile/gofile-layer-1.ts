import crypto from "node:crypto";
import path from "node:path";
import vm from "node:vm";
import { logger } from "../../logger";
import { SystemPath } from "../../system-path";
import { RequestTimeoutError } from "./gofile-shared";

export class GofileApiLayer1 {
  protected static readonly defaultUserAgent =
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  protected static readonly language = "en-US";

  protected static readonly timeoutMs = 15000;

  protected static readonly websiteUrl = "https://gofile.io/";

  protected static readonly websiteTokenScriptUrls = [
    "https://gofile.io/js/wt.obf.js",
    "https://gofile.io/dist/js/wt.obf.js",
  ];

  protected static readonly alternateCdnBaseUrl = "https://gofilecdn.eu.cc";

  protected static readonly alternateCdnProbeTimeoutMs = 5000;

  protected static readonly alternateCdnProbeTtlMs = 15000;

  protected static readonly alternateCdnProbeCache = new Map<
    string,
    { result: string | null; expiresAt: number }
  >();

  protected static readonly pageSize = 1000;

  protected static readonly cacheVersion = 1;

  protected static token?: string;

  protected static authorizePromise?: Promise<string>;

  protected static websiteTokenSecret?: string;

  protected static websiteTokenSecretPromise?: Promise<string>;

  protected static get userAgent() {
    return (
      process.env.GOFILE_USER_AGENT ??
      process.env.GF_USERAGENT ??
      this.defaultUserAgent
    );
  }

  protected static get configuredToken() {
    return process.env.GOFILE_TOKEN?.trim() || undefined;
  }

  protected static get cachePath() {
    return path.join(SystemPath.getPath("userData"), "gofile-guest-token.json");
  }

  protected static async sleep(ms: number) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  protected static isRetryableStatus(status: number) {
    return [408, 425, 429, 500, 502, 503, 504].includes(status);
  }

  protected static async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs = this.timeoutMs
  ) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      return await fetch(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new RequestTimeoutError(
          `Request timed out: ${init.method} ${url}`
        );
      }

      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  protected static async readJsonPayload<T>(
    response: Response,
    request: string
  ): Promise<T | null> {
    const body = await response.text();

    try {
      return JSON.parse(body) as T;
    } catch {
      const contentType =
        response.headers.get("content-type") || "no content-type";
      logger.warn(
        `[Gofile] ${request} returned a non-JSON response: HTTP ${response.status} (${contentType})`
      );
      return null;
    }
  }

  protected static extractWebsiteTokenSecret(script: string) {
    let rawHashInput: string | undefined;
    const probeUserAgent = "HydraGofileUserAgent";
    const probeLanguage = "HydraGofileLanguage";
    const probeToken = "HydraGofileToken";
    const navigator = {
      userAgent: probeUserAgent,
      language: probeLanguage,
    };
    const context = vm.createContext(
      {
        appdata: {},
        crypto: crypto.webcrypto,
        console: {
          error: () => {},
          log: () => {},
          warn: () => {},
        },
        Date,
        Math,
        navigator,
        URLSearchParams,
        window: {
          crypto: crypto.webcrypto,
          location: {
            hostname: "gofile.io",
            search: "",
          },
          navigator,
        },
      },
      {
        name: "gofile-website-token",
      }
    ) as vm.Context & Record<string, unknown>;

    vm.runInContext(script, context, { timeout: 1000 });

    if (typeof context.generateWT !== "function") {
      throw new Error("Gofile WT generator was not found");
    }

    context._sha256 = (input: unknown) => {
      rawHashInput = String(input);
      return "0".repeat(64);
    };

    vm.runInContext(`generateWT(${JSON.stringify(probeToken)})`, context, {
      timeout: 1000,
    });

    if (!rawHashInput) {
      throw new Error("Gofile WT generator did not hash any input");
    }

    const expectedPrefix = `${probeUserAgent}::${probeLanguage}::${probeToken}::`;
    if (!rawHashInput.startsWith(expectedPrefix)) {
      throw new Error("Gofile WT generator format is unsupported");
    }

    const [, ...secretParts] = rawHashInput
      .slice(expectedPrefix.length)
      .split("::");
    const secret = secretParts.join("::").trim();

    if (!secret) {
      throw new Error("Gofile WT secret was empty");
    }

    return secret;
  }

  protected static async discoverWebsiteTokenScriptUrl() {
    try {
      const response = await this.fetchWithTimeout(this.websiteUrl, {
        method: "GET",
        headers: {
          "User-Agent": this.userAgent,
          Accept: "text/html,application/xhtml+xml",
        },
      });

      if (!response.ok) {
        return undefined;
      }

      const html = await response.text();
      const match = html.match(
        /<script[^>]+src=["']([^"']*wt[^"'/]*\.js)["']/i
      );

      if (!match) {
        return undefined;
      }

      const scriptUrl = new URL(match[1], this.websiteUrl);
      const websiteHostname = new URL(this.websiteUrl).hostname;
      const isWebsiteHost =
        scriptUrl.hostname === websiteHostname ||
        scriptUrl.hostname.endsWith(`.${websiteHostname}`);

      if (scriptUrl.protocol !== "https:" || !isWebsiteHost) {
        logger.warn(
          `[Gofile] Ignoring WT script URL outside the Gofile origin: ${scriptUrl.href}`
        );
        return undefined;
      }

      return scriptUrl.href;
    } catch (error) {
      logger.warn("[Gofile] Failed to discover WT script URL", error);
      return undefined;
    }
  }

  protected static async fetchWebsiteTokenScript(url: string) {
    const response = await this.fetchWithTimeout(url, {
      method: "GET",
      headers: {
        "User-Agent": this.userAgent,
        Accept: "application/javascript, text/javascript, */*;q=0.8",
        Referer: this.websiteUrl,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to load Gofile WT script: ${response.status}`);
    }

    const script = await response.text();

    if (script.trimStart().startsWith("<")) {
      throw new Error(`Gofile WT script URL returned markup: ${url}`);
    }

    return script;
  }
}
