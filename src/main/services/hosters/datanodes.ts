import type { ResolvedHosterDownload } from "./electron-hoster-resolver";

const HOSTER_BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DATANODES_ORIGIN = "https://datanodes.to";
const ASSET_EXT_RE =
  /\.(?:css|js|mjs|map|svg|png|jpe?g|gif|webp|ico|woff2?|ttf|eot)(?:\?|$)/i;

const log = {
  warn: (...args: unknown[]) => console.warn(...args),
  log: (...args: unknown[]) => console.log(...args),
};

export function isLikelyDatanodesDownloadUrl(
  candidate: string,
  originalUri: string
): boolean {
  if (!candidate || candidate === originalUri) return false;
  if (!/^https?:\/\//i.test(candidate)) return false;
  if (ASSET_EXT_RE.test(candidate)) return false;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.hostname === "datanodes.to" &&
      (parsed.pathname === "/" || parsed.pathname === "/download")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class DatanodesApi {
  public static extractFileCode(
    uri: string
  ): { code: string; fileName: string } | null {
    try {
      const parsed = new URL(uri);
      const segments = parsed.pathname.split("/").filter(Boolean);
      if (segments.length === 0) return null;
      const code = segments[0];
      if (!code || code.toLowerCase() === "download") return null;
      const fileName = segments[1] ? decodeURIComponent(segments[1]) : "";
      return { code, fileName };
    } catch {
      return null;
    }
  }

  public static async resolveDirectXFileSharing(
    uri: string
  ): Promise<ResolvedHosterDownload | null> {
    const extracted = this.extractFileCode(uri);
    if (!extracted) return null;

    const { code, fileName } = extracted;
    const cookies = new Map<string, string>([
      ["lang", "english"],
      ["file_code", code],
    ]);
    if (fileName) {
      cookies.set("file_name", encodeURIComponent(fileName));
    }

    let rand = "";
    let referer = `${DATANODES_ORIGIN}/download`;
    try {
      const initialRes = await fetch(uri, {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": HOSTER_BROWSER_USER_AGENT,
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        },
      });
      for (const sc of initialRes.headers.getSetCookie?.() ?? []) {
        const [pair] = sc.split(";");
        const sep = pair.indexOf("=");
        if (sep > 0) {
          cookies.set(pair.slice(0, sep).trim(), pair.slice(sep + 1).trim());
        }
      }
      if (initialRes.ok) {
        const html = await initialRes.text();
        const randMatch =
          /name=["']rand["'][^>]*value=["']([^"']*)["']/i.exec(html);
        if (randMatch?.[1]) rand = randMatch[1];
        const refMatch =
          /name=["']referer["'][^>]*value=["']([^"']*)["']/i.exec(html);
        if (refMatch?.[1]) referer = refMatch[1];
      }
    } catch {
      // Continue with direct POST using extracted code
    }

    const cookieHeader = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const baseHeaders: Record<string, string> = {
      "User-Agent": HOSTER_BROWSER_USER_AGENT,
      Referer: uri,
      Cookie: cookieHeader,
    };

    const formBody = new URLSearchParams({
      op: "download2",
      id: code,
      rand,
      referer,
      method_free: "Free Download >>",
      method_premium: "",
      dl: "1",
      down_direct: "1",
    });

    try {
      const response = await fetch(`${DATANODES_ORIGIN}/download`, {
        method: "POST",
        redirect: "manual",
        headers: {
          ...baseHeaders,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json, text/html, */*",
          Origin: DATANODES_ORIGIN,
        },
        body: formBody,
      });

      const location = response.headers.get("location");
      if (location && isLikelyDatanodesDownloadUrl(location, uri)) {
        await response.body?.cancel().catch(() => {});
        return { url: decodeURIComponent(location), headers: baseHeaders };
      }

      const contentType = response.headers.get("content-type") || "";
      const bodyText = await response.text();

      if (
        contentType.includes("application/json") ||
        bodyText.trim().startsWith("{")
      ) {
        try {
          const parsed = JSON.parse(bodyText) as {
            url?: string;
            link?: string;
          };
          const directLink = parsed.url || parsed.link;
          if (directLink && isLikelyDatanodesDownloadUrl(directLink, uri)) {
            return {
              url: decodeURIComponent(directLink),
              headers: baseHeaders,
            };
          }
        } catch {
          // ignore malformed json
        }
      }

      // Only accept explicit file/CDN download links (never CSS/JS/page assets)
      const directHrefMatch =
        /https?:\/\/[a-z0-9.-]+\.datanodes\.to(?::\d+)?\/d\/[^\s"'<>]+/i.exec(
          bodyText
        );
      if (
        directHrefMatch?.[0] &&
        isLikelyDatanodesDownloadUrl(directHrefMatch[0], uri)
      ) {
        return {
          url: decodeURIComponent(directHrefMatch[0]),
          headers: baseHeaders,
        };
      }
    } catch (err) {
      log.warn("[Datanodes] Direct XFileSharing resolution failed:", err);
    }

    return null;
  }

  public static async resolveDownload(
    uri: string
  ): Promise<ResolvedHosterDownload> {
    const direct = await this.resolveDirectXFileSharing(uri);
    if (direct) {
      log.log("[Datanodes] Resolved direct link locally");
      return direct;
    }

    const { resolveHosterViaBrowserWindow } = await import(
      "./electron-hoster-resolver"
    );
    const browserResolved = await resolveHosterViaBrowserWindow(uri, {
      selectors: [
        "#method_free",
        "button[name='method_free']",
        "input[name='method_free']",
        "#downloadbtn",
        "button#downloadbtn",
        "a[download]",
        "button[type='submit']",
      ],
    });
    if (browserResolved) {
      log.log("[Datanodes] Resolved direct link via browser resolver");
      return browserResolved;
    }

    throw new Error(
      "Link do Datanodes indisponível ou expirado. Tente outro servidor de download."
    );
  }

  public static async getDownloadUrl(uri: string): Promise<string> {
    const resolved = await this.resolveDownload(uri);
    return resolved.url;
  }
}
