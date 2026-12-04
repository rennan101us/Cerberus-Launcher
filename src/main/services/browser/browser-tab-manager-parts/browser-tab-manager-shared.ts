import path from "node:path";
import { WebContentsView } from "electron";

export const BROWSER_WEB_PRELOAD_PATH = path.join(
  __dirname,
  "../preload/browser-web-preload.js"
);

export function getCleanChromeVersion(): string {
  return process.versions.chrome || "134.0.0.0";
}

export function getCleanChromiumUserAgent(): string {
  const chromeVersion = getCleanChromeVersion();
  return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
}

export function getCleanSecChUa(): string {
  const major = getCleanChromeVersion().split(".")[0] || "134";
  return `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not:A-Brand";v="99"`;
}

export function isAuthOrCheckoutPopup(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host.includes("accounts.google.") ||
      host.includes("login.live.com") ||
      host.includes("login.microsoftonline.com") ||
      host.includes("epicgames.com") ||
      host.includes("nvidia.com") ||
      host.includes("geforcenow.com") ||
      host.startsWith("auth.") ||
      host.includes(".auth.")
    );
  } catch {
    return false;
  }
}

export const MAX_BROWSER_TABS = 12;

export interface BrowserTabInfo {
  id: string;
  url: string;
  title: string;
  favicon: string | null;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  blockedCount: number;
  isCloudGame?: boolean;
  adblockEnabled: boolean;
}

export interface BrowserTabsState {
  tabs: BrowserTabInfo[];
  activeTabId: string | null;
}

export interface InternalTab {
  id: string;
  view: WebContentsView;
  info: BrowserTabInfo;
  onClose?: () => void;
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}
