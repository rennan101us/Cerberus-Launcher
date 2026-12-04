export const DEFAULT_RESOLVER_TIMEOUT_MS = 60_000;

export const INTERACTIVE_RESOLVER_TIMEOUT_MS = 120_000;

export const POLL_INTERVAL_MS = 1_200;

export const HUMAN_GATE_REVEAL_DELAY_MS = 4_000;

export const HOSTER_BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface ResolvedHosterDownload {
  url: string;
  headers: Record<string, string>;
}

export interface BrowserHosterResolverOptions {
  selectors?: string[];
  timeoutMs?: number;
  interactiveTimeoutMs?: number;
}

export const DEFAULT_DOWNLOAD_SELECTORS = [
  "a[download]",
  "#downloadbtn",
  "button#downloadbtn",
  "input[name='method_free']",
  "button[name='method_free']",
  "#method_free",
  "button.download-btn",
  "a.download-btn",
  "a.btn-download",
  "button#download-btn",
  "a#download-link",
  "form[name='F1'] button[type='submit']",
  "form[name='F1'] input[type='submit']",
  "form[action*='download'] button[type='submit']",
];

export async function collectSessionCookieHeader(
  resolverSession: Electron.Session,
  urls: string[]
): Promise<string> {
  const cookieMap = new Map<string, string>();
  for (const targetUrl of urls) {
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) continue;
    try {
      const cookies = await resolverSession.cookies.get({ url: targetUrl });
      for (const c of cookies) {
        if (c.name && c.value !== undefined) {
          cookieMap.set(c.name, c.value);
        }
      }
    } catch {
      // ignore invalid URL
    }
  }
  return [...cookieMap.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}
