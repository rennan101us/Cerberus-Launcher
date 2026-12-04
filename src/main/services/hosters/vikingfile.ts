import type { ResolvedHosterDownload } from "./electron-hoster-resolver";

const HOSTER_BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ASSET_EXT_RE =
  /\.(?:css|js|mjs|map|svg|png|jpe?g|gif|webp|ico|woff2?|ttf|eot)(?:\?|$)/i;
const IGNORED_CDN_HOSTS = [
  "cdn.jsdelivr.net",
  "cdnjs.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "unpkg.com",
];

export function isLikelyVikingFileDownloadUrl(
  candidate: string,
  originalUri: string
): boolean {
  if (!candidate || candidate === originalUri) return false;
  if (!/^https?:\/\//i.test(candidate)) return false;
  if (ASSET_EXT_RE.test(candidate)) return false;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    if (IGNORED_CDN_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class VikingFileApi {
  private static extractFileHash(uri: string): string | null {
    try {
      const parsed = new URL(uri);
      const segments = parsed.pathname.split("/").filter(Boolean);
      const fIndex = segments.indexOf("f");
      if (fIndex >= 0 && segments[fIndex + 1]) {
        return segments[fIndex + 1];
      }
      return segments[segments.length - 1] ?? null;
    } catch {
      return null;
    }
  }

  private static async resolveDirect(
    uri: string
  ): Promise<ResolvedHosterDownload | null> {
    const cookies = new Map<string, string>();
    try {
      const res = await fetch(uri, {
        redirect: "follow",
        headers: {
          "User-Agent": HOSTER_BROWSER_USER_AGENT,
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });
      if (!res.ok) return null;

      for (const sc of res.headers.getSetCookie?.() ?? []) {
        const [pair] = sc.split(";");
        const sep = pair.indexOf("=");
        if (sep > 0) {
          cookies.set(pair.slice(0, sep).trim(), pair.slice(sep + 1).trim());
        }
      }

      const cookieHeader = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      const headers: Record<string, string> = {
        "User-Agent": HOSTER_BROWSER_USER_AGENT,
        Referer: uri,
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      };

      const html = await res.text();
      const patterns = [
        /data-(?:download-)?url=["'](https?:\/\/[^\s"'<>]+)["']/i,
        /["'](https?:\/\/(?:[a-z0-9-]+\.)?vikingfile\.com\/(?:d|download)\/[^\s"'<>]+)["']/i,
        /["'](https?:\/\/[^\s"'<>]+\.(?:r2\.cloudflarestorage\.com|b-cdn\.net|backblazeb2\.com|s3\.amazonaws\.com)\/[^\s"'<>]+)["']/i,
      ];

      for (const pattern of patterns) {
        const match = pattern.exec(html);
        if (match?.[1] && isLikelyVikingFileDownloadUrl(match[1], uri)) {
          return { url: match[1], headers };
        }
      }

      const hash = this.extractFileHash(uri);
      if (hash) {
        const apiOrigin = (() => {
          try {
            return new URL(uri).origin;
          } catch {
            return "https://vikingfile.com";
          }
        })();
        const apiRes = await fetch(
          `${apiOrigin}/api/get-download-url`,
          {
            method: "POST",
            headers: {
              ...headers,
              "Content-Type": "application/x-www-form-urlencoded",
              Origin: apiOrigin,
            },
            body: new URLSearchParams({ hash }),
          }
        );
        if (apiRes.ok) {
          const data = (await apiRes.json().catch(() => null)) as {
            url?: string;
            link?: string;
          } | null;
          const direct = data?.url || data?.link;
          if (direct && isLikelyVikingFileDownloadUrl(direct, uri)) {
            return { url: direct, headers };
          }
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  public static async resolveDownload(
    uri: string
  ): Promise<ResolvedHosterDownload> {
    const direct = await this.resolveDirect(uri);
    if (direct && direct.url !== uri) {
      return direct;
    }

    const { resolveHosterViaBrowserWindow } = await import(
      "./electron-hoster-resolver"
    );
    const browserResolved = await resolveHosterViaBrowserWindow(uri, {
      selectors: [
        "a[download]",
        "#download-btn",
        "button#download-btn",
        "a#download-link",
        ".download-btn",
        "form[action*='download'] button[type='submit']",
      ],
    });
    if (browserResolved && browserResolved.url !== uri) {
      return browserResolved;
    }

    throw new Error(
      "Link do VikingFile indisponível ou expirado. Tente outro servidor de download."
    );
  }

  public static async getDownloadUrl(uri: string): Promise<string> {
    const resolved = await this.resolveDownload(uri);
    return resolved.url;
  }
}
