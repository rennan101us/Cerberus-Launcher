import { setTimeout as sleep } from "node:timers/promises";
import { logger } from "../logger";
import type { ResolvedHosterDownload } from "./electron-hoster-resolver";

const HOSTER_BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const FILEKEEPER_ORIGIN = "https://filekeeper.net";
const MAX_REDIRECTS = 5;
const MAX_COUNTDOWN_SECONDS = 30;

interface FileKeeperResponse {
  response: Response;
  url: string;
  /** True when FileKeeper redirected to another host, which serves the file. */
  leftSite: boolean;
}

/**
 * FileKeeper runs XFileSharing: the file page shows a short countdown, then a
 * form post redirects to the file on its download host.
 * Falls back to the isolated Electron BrowserWindow resolver whenever
 * Cloudflare, captcha, or dynamic JS prevents direct HTTP resolution.
 */
export class FileKeeperApi {
  private static async request(
    url: string,
    cookies: Map<string, string>,
    init: RequestInit = {}
  ): Promise<FileKeeperResponse> {
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
      const response = await fetch(url, {
        ...init,
        redirect: "manual",
        headers: {
          ...init.headers,
          "User-Agent": HOSTER_BROWSER_USER_AGENT,
          Cookie: [...cookies]
            .map(([name, value]) => `${name}=${value}`)
            .join("; "),
        },
      });
      for (const cookie of response.headers.getSetCookie?.() ?? []) {
        const [pair] = cookie.split(";");
        const separator = pair.indexOf("=");
        if (separator > 0) {
          cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
        }
      }

      const location = response.headers.get("location");
      if (!location) return { response, url, leftSite: false };
      await response.body?.cancel();
      url = new URL(location, url).href;
      if (new URL(url).origin !== FILEKEEPER_ORIGIN) {
        return { response, url, leftSite: true };
      }
      init = {};
    }
    throw new Error("FileKeeper redirected too many times");
  }

  private static async resolveDirect(
    uri: string
  ): Promise<ResolvedHosterDownload | null> {
    const cookies = new Map<string, string>();
    const page = await this.request(uri, cookies);
    if (page.response.status === 404) {
      throw new Error("Arquivo não encontrado ou removido no FileKeeper.");
    }
    if (page.leftSite && /^https?:\/\//i.test(page.url)) {
      const cookieHeader = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      return {
        url: page.url,
        headers: {
          "User-Agent": HOSTER_BROWSER_USER_AGENT,
          Referer: uri,
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
      };
    }
    if (!page.response.ok) {
      // Likely Cloudflare 403/503 — fall back to browser resolver
      return null;
    }

    const readFrom = (sourceHtml: string, name: string) =>
      new RegExp(`data-${name}="([^"]*)"`, "i").exec(sourceHtml)?.[1] ??
      new RegExp(
        `<input[^>]*name=["']${name}["'][^>]*value=["']([^"']*)["']`,
        "i"
      ).exec(sourceHtml)?.[1] ??
      new RegExp(
        `<input[^>]*value=["']([^"']*)["'][^>]*name=["']${name}["']`,
        "i"
      ).exec(sourceHtml)?.[1];

    const extractDirectLinkFromHtml = (sourceHtml: string): string | null => {
      const patterns = [
        /href=["'](https?:\/\/[^"'\s<>]+\/d\/[^"'\s<>]+)["']/i,
        /href=["'](https?:\/\/[^"'\s<>]+\/(?:files|cgi-bin\/dl\.cgi)\/[^"'\s<>]+)["']/i,
        /window\.location(?:\.href)?\s*=\s*["'](https?:\/\/[^"'\s<>]+)["']/i,
      ];
      for (const re of patterns) {
        const match = re.exec(sourceHtml);
        if (match?.[1] && !match[1].includes("filekeeper.net/login")) {
          return match[1];
        }
      }
      return null;
    };

    let currentHtml = await page.response.text();
    let currentUrl = page.url;

    const directInFirstPage = extractDirectLinkFromHtml(currentHtml);
    if (directInFirstPage) {
      const cookieHeader = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      return {
        url: directInFirstPage,
        headers: {
          "User-Agent": HOSTER_BROWSER_USER_AGENT,
          Referer: currentUrl,
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
      };
    }

    const initialOp = readFrom(currentHtml, "op");
    if (initialOp === "download1") {
      const id1 = readFrom(currentHtml, "id") ?? readFrom(currentHtml, "code");
      if (id1) {
        const step1 = await this.request(currentUrl, cookies, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Referer: currentUrl,
          },
          body: new URLSearchParams({
            op: "download1",
            usr_login: readFrom(currentHtml, "usr_login") ?? "",
            id: id1,
            fname: readFrom(currentHtml, "fname") ?? "",
            referer: readFrom(currentHtml, "referer") ?? "",
            method_free: readFrom(currentHtml, "method_free") || "Free Download",
          }),
        });
        if (step1.leftSite && /^https?:\/\//i.test(step1.url)) {
          const cookieHeader = [...cookies]
            .map(([k, v]) => `${k}=${v}`)
            .join("; ");
          return {
            url: step1.url,
            headers: {
              "User-Agent": HOSTER_BROWSER_USER_AGENT,
              Referer: currentUrl,
              ...(cookieHeader ? { Cookie: cookieHeader } : {}),
            },
          };
        }
        if (step1.response.ok) {
          currentUrl = step1.url;
          currentHtml = await step1.response.text();
        }
      }
    }

    const read = (name: string) => readFrom(currentHtml, name);
    const code = read("code") ?? read("id");
    if (!code) return null;
    if (read("has-password") === "true") {
      throw new Error("Este arquivo no FileKeeper é protegido por senha.");
    }
    if (read("has-captcha") === "true") {
      // Let the browser resolver reveal the captcha to the user
      return null;
    }

    const countdown = Math.min(
      Number(read("countdown")) || 0,
      MAX_COUNTDOWN_SECONDS
    );
    if (countdown > 0) {
      await sleep(countdown * 1000);
    }

    const result = await this.request(currentUrl, cookies, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: currentUrl,
      },
      body: new URLSearchParams({
        op: "download2",
        id: code,
        rand: read("rand") ?? "",
        referer: read("referer") ?? "",
        method_free: read("method") || read("method_free") || "Free download",
        down_direct: "1",
      }),
    });

    let finalDownloadUrl: string | null = result.leftSite ? result.url : null;
    if (!finalDownloadUrl && result.response.ok) {
      const resultHtml = await result.response.text();
      finalDownloadUrl = extractDirectLinkFromHtml(resultHtml);
    }
    if (!finalDownloadUrl) return null;

    const cookieHeader = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    logger.log(`[FileKeeper] Resolved download link for ${code}`);
    return {
      url: finalDownloadUrl,
      headers: {
        "User-Agent": HOSTER_BROWSER_USER_AGENT,
        Referer: currentUrl,
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
    };
  }

  public static async resolveDownload(
    uri: string
  ): Promise<ResolvedHosterDownload> {
    const parsedUri = new URL(uri);
    if (!parsedUri.hostname.endsWith("filekeeper.net")) {
      throw new Error("URL do FileKeeper inválida.");
    }

    try {
      const direct = await this.resolveDirect(uri);
      if (direct) return direct;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("não encontrado") || msg.includes("senha")) {
        throw err;
      }
      logger.warn("[FileKeeper] Direct resolution failed, trying browser:", err);
    }

    const { resolveHosterViaBrowserWindow } = await import(
      "./electron-hoster-resolver"
    );
    const browserResolved = await resolveHosterViaBrowserWindow(uri, {
      selectors: [
        "#downloadbtn",
        "button#downloadbtn",
        "input[name='method_free']",
        "button[name='method_free']",
        "a[download]",
        "form[name='F1'] button[type='submit']",
        "form[name='F1'] input[type='submit']",
      ],
    });
    if (browserResolved) {
      logger.log("[FileKeeper] Resolved download link via browser resolver");
      return browserResolved;
    }

    throw new Error(
      "Link do FileKeeper indisponível ou expirado. Tente outro servidor de download."
    );
  }

  public static async getDownloadUrl(uri: string): Promise<string> {
    const resolved = await this.resolveDownload(uri);
    return resolved.url;
  }
}
