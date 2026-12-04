export interface BrowserTabInfo {
  id: string;
  url: string;
  title: string;
  adblockEnabled?: boolean;
  blockedCount?: number;
  isCloudGame?: boolean;
}

export interface BrowserStatePayload {
  tabs: BrowserTabInfo[];
  activeTabId: string | null;
}

export function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^(javascript|data|file|vbscript|about):/i.test(trimmed)) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}
