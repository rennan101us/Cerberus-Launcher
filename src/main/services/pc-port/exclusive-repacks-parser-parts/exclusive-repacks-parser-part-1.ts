import crypto from "node:crypto";
import { ExternalProviderService } from "@main/services/providers/external-provider-service";

export const CERBERUS_SUPPORTED_URI_PREFIXES = ["magnet:"];

export function getSupportedDownloadUriPrefixes(): string[] {
  const cfg = ExternalProviderService.getPcPortConfig();
  if (cfg?.supportedUriPrefixes?.length) {
    return cfg.supportedUriPrefixes;
  }
  return CERBERUS_SUPPORTED_URI_PREFIXES;
}

export function isCerberusSupportedDownloadUri(uri: string): boolean {
  if (
    getSupportedDownloadUriPrefixes().some((prefix) => uri.startsWith(prefix))
  ) {
    return true;
  }
  return /^https?:\/\/archive\.org\/download\/.+/i.test(uri);
}

export interface ExclusiveRepacksIndexItem {
  title: string;
  postUrl: string;
  canonicalPostUrl: string;
}

export interface ParsedExclusiveRepacksPost {
  id: string;
  postUrl: string;
  title: string;
  rawTitle: string;
  normalizedTitle: string;
  version: string | null;
  fileSize: string | null;
  coverUrl: string | null;
  compatibleUris: string[];
  externalUris: string[];
  isPcPort: boolean;
  portSignals: string[];
}

export const EXCLUSIVE_REPACKS_DEFAULT_INDEX_URL = "";

export function getPcPortDefaultIndexUrl(): string {
  return ExternalProviderService.getPcPortConfig()?.indexUrl || "";
}

export function getPcPortIndexHost(): string {
  return (ExternalProviderService.getPcPortConfig()?.indexHost || "").toLowerCase();
}

export const NON_DOWNLOAD_HOST_PATTERNS = [
  /wordpress\.org/i,
  /youtu\.be/i,
  /youtube\.com/i,
  /twitter\.com/i,
  /x\.com/i,
  /discord\.gg/i,
  /discord\.com/i,
  /t\.me/i,
  /reddit\.com/i,
  /facebook\.com/i,
  /instagram\.com/i,
  /gravatar\.com/i,
];

export const IGNORED_INDEX_PATH_PATTERNS = [
  /^\/?$/i,
  /\/exclusive-repacks\/?$/i,
  /\/feed\/?$/i,
  /\/comments\//i,
  /\/wp-json\//i,
  /\/wp-content\//i,
  /\/category\//i,
  /\/tag\//i,
  /\/author\//i,
  /\/page\/\d+/i,
];

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#8211;|&ndash;/gi, "–")
    .replace(/&#8212;|&mdash;/gi, "—")
    .replace(/&#8217;|&rsquo;/gi, "’")
    .replace(/&#8216;|&lsquo;/gi, "‘")
    .replace(/&#8220;|&ldquo;/gi, '"')
    .replace(/&#8221;|&rdquo;/gi, '"')
    .replace(/&#038;|&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCharCode(n) : "";
    });
}

export function stripHtmlToText(html: string): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  return decodeHtmlEntities(
    withoutScripts.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
  ).trim();
}

export function canonicalizePostUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = "";
    parsed.search = "";
    parsed.hostname = parsed.hostname.toLowerCase();
    let pathname = parsed.pathname.replace(/\/{2,}/g, "/");
    if (!pathname.endsWith("/")) {
      pathname += "/";
    }
    parsed.pathname = pathname;
    return parsed.toString();
  } catch {
    return rawUrl.trim().replace(/\/+$/, "") + "/";
  }
}

export function createPcPortEntryId(postUrl: string): string {
  const canonical = canonicalizePostUrl(postUrl);
  const hash = crypto
    .createHash("sha256")
    .update(canonical)
    .digest("hex")
    .slice(0, 16);
  return `pcport_${hash}`;
}

export function normalizePcPortTitle(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isExclusiveRepacksUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  const lower = url.trim().toLowerCase();
  const providerIndex = getPcPortDefaultIndexUrl().toLowerCase();
  const providerHost = getPcPortIndexHost();
  return (
    (Boolean(providerIndex) && lower.includes(providerIndex.replace(/^https?:\/\//, ""))) ||
    (Boolean(providerHost) && lower.includes(providerHost)) ||
    /\/sources\/(?:pc-port|exclusive-repacks)\.json(?:$|[?#])/i.test(lower)
  );
}

export function cleanPortDisplayTitle(rawTitle: string): string {
  return decodeHtmlEntities(rawTitle)
    .replace(/\[(?:Repack|Port)[^\]]*\]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractPortVersion(text: string): string | null {
  const match = text.match(/\b(v\d+(?:\.\d+){1,3}[a-z]?)\b/i);
  return match?.[1] ?? null;
}

export function extractPortFileSize(plainText: string): string | null {
  const match = plainText.match(
    /(?:Repack\s+Size|Download\s+Size|File\s+Size|Size)\s*[:\-]?\s*([\d.,]+\s*(?:GB|MB|TB|GiB|MiB))/i
  );
  return match?.[1]?.trim() ?? null;
}

export function classifyPcPortEntry(
  title: string,
  bodyText: string
): { isPcPort: boolean; signals: string[] } {
  const combined = `${title}\n${bodyText}`;
  const signals: string[] = [];

  const strongPatterns: Array<[string, RegExp]> = [
    ["PC Port", /\bpc\s*port\b/i],
    ["PC Recompiled", /\bpc\s*recompil(?:ed|ation)?\b/i],
    ["Recompiled for PC", /\brecompiled\s+for\s+pc\b/i],
    ["Static Recompilation", /\b(?:static\s+)?recompil(?:ed|ation)\b/i],
    ["Native on Windows", /\brunning\s+natively\s+on\s+windows\b/i],
    ["Native PC", /\b(?:native\s+pc|pc\s+native)\b/i],
    ["Ported to PC", /\bport(?:ed)?\s+(?:to|for)\s+(?:pc|windows)\b/i],
    [
      "Decompilation / Recomp Project",
      /\b(?:decompilation|ship\s+of\s+harkinian|2ship2harkinian|zelda64recomp|xenonrecomp|n64recomp|ps4\s+port|console\s+port)\b/i,
    ],
    [
      "For PC Native",
      /\bfor\s+pc\b[\s\S]{0,160}\b(?:native(?:ly)?|vulkan|playstation|ps[1-5]|nintendo|xbox|shadps4|launcher)\b/i,
    ],
  ];

  for (const [label, regex] of strongPatterns) {
    if (regex.test(combined)) {
      signals.push(label);
    }
  }

  const hasConsoleOrigin =
    /\b(?:playstation\s*[1-5]|ps[2-5]|nintendo\s*(?:64|switch|gamecube|wii)|xbox\s*360|shadps4)\b/i.test(
      combined
    );
  const hasPcNativeContext =
    /\b(?:native(?:ly)?|vulkan|windows\s*1[01]|pc\s*launcher|port)\b/i.test(
      combined
    );

  if (hasConsoleOrigin && hasPcNativeContext && signals.length === 0) {
    signals.push("Console-to-PC Native/Port");
  }

  return {
    isPcPort: signals.length > 0,
    signals,
  };
}

export function extractArticleHtml(html: string): string {
  const contentStart = html.search(/class=["'][^"']*entry-content[^"']*["']/i);
  if (contentStart >= 0) {
    const tagClose = html.indexOf(">", contentStart);
    const sliceStart = tagClose >= 0 ? tagClose + 1 : contentStart;
    const articleEnd = html.indexOf("</article>", sliceStart);
    return articleEnd > sliceStart
      ? html.slice(sliceStart, articleEnd)
      : html.slice(sliceStart);
  }
  return html;
}
