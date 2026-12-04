export interface AnkerParsedSearchItem {
  title: string;
  url: string;
  version: string | null;
}

export interface AnkerParsedGamePage {
  title: string;
  version: string | null;
  fileSize: string | null;
  uris: string[];
  hasAuthRequiredLinks: boolean;
}

const SUPPORTED_DIRECT_PREFIXES = [
  "magnet:",
  "https://gofile.io",
  "https://pixeldrain.com",
  "https://datanodes.to",
  "https://www.mediafire.com",
  "https://mediafire.com",
  "https://fuckingfast.co",
  "https://fuckingfast.net",
  "https://vikingfile.com",
  "https://vik1ngfile.site",
  "https://www.rootz.so",
  "https://filekeeper.net/",
  "https://1fichier.com",
];

const isSupportedUri = (uri: string): boolean =>
  SUPPORTED_DIRECT_PREFIXES.some((prefix) => uri.startsWith(prefix)) ||
  uri.endsWith(".torrent");

export const isAnkerGamesUrl = (url?: string | null): boolean =>
  typeof url === "string" && url.toLowerCase().includes("ankergames.net");

export const isAnkerGamesSource = (
  source?: { url?: string | null; name?: string | null } | null
): boolean =>
  Boolean(
    source &&
      (isAnkerGamesUrl(source.url) ||
        source.name?.toLowerCase().includes("ankergames"))
  );

export const normalizeAnkerTitle = (value: string): string =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const parseAnkerVersion = (text?: string | null): string | null => {
  if (!text) return null;
  const clean = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const patterns = [
    /\b(v\d+(?:\.\d+){1,3}[a-z]?)\b/i,
    /\b(Build\s*\.?\s*\d{5,})\b/i,
    /\bVersion\s*[:\-]?\s*([0-9]+(?:\.[0-9]+){1,3}[a-z]?)\b/i,
  ];
  for (const regex of patterns) {
    const match = clean.match(regex);
    if (match?.[1]) {
      return match[1].replace(/\s+/g, " ").trim();
    }
  }
  return null;
};

const tokenizeVersion = (version: string): number[] => {
  const nums = version.match(/\d+/g);
  return nums ? nums.map((n) => Number.parseInt(n, 10)) : [];
};

/**
 * Returns > 0 if `available` is newer than `installed`, 0 if equal, < 0 if older.
 */
export const compareGameVersions = (
  installed?: string | null,
  available?: string | null
): number => {
  if (!installed || !available) return 0;
  const normA = installed.trim().toLowerCase();
  const normB = available.trim().toLowerCase();
  if (normA === normB) return 0;

  const isBuildA = normA.startsWith("build");
  const isBuildB = normB.startsWith("build");
  if (isBuildA !== isBuildB) {
    // Different versioning schemes (e.g. Build vs v1.x) — treat string mismatch as update only when both are valid
    return normB !== normA ? 1 : 0;
  }

  const partsA = tokenizeVersion(normA);
  const partsB = tokenizeVersion(normB);
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const a = partsA[i] ?? 0;
    const b = partsB[i] ?? 0;
    if (b !== a) return b - a;
  }
  return normB.localeCompare(normA);
};

export const parseAnkerSearchHtml = (html: string): AnkerParsedSearchItem[] => {
  const results: AnkerParsedSearchItem[] = [];
  const seen = new Set<string>();
  const linkRegex =
    /<a[^>]+href=["'](https?:\/\/(?:www\.)?ankergames\.net\/game\/[^"'#?]+|\/game\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  for (const match of html.matchAll(linkRegex)) {
    const rawHref = match[1]?.trim();
    if (!rawHref) continue;
    const url = rawHref.startsWith("http")
      ? rawHref
      : `https://ankergames.net${rawHref}`;
    if (seen.has(url)) continue;

    const rawText = match[2]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!rawText || rawText.length < 2) continue;

    seen.add(url);
    results.push({
      title: rawText,
      url,
      version: parseAnkerVersion(rawText),
    });
  }

  return results;
};

export const parseAnkerGamePageHtml = (
  html: string,
  pageUrl: string,
  fallbackTitle: string
): AnkerParsedGamePage => {
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = h1Match
    ? h1Match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
    : fallbackTitle;

  const version = parseAnkerVersion(title) ?? parseAnkerVersion(html);

  const plain = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const sizeMatch = plain.match(
    /(?:Size|File\s*Size|Download\s*Size)\s*[:\-]?\s*([\d.,]+\s*(?:GB|MB|TB|GiB|MiB))/i
  );
  const fileSize = sizeMatch ? sizeMatch[1].trim() : null;

  const uris: string[] = [];
  const seen = new Set<string>();
  let hasAuthRequiredLinks = false;

  const hrefRegex = /href=["']([^"']+)["']/gi;
  for (const match of html.matchAll(hrefRegex)) {
    const rawHref = match[1]?.trim();
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("javascript:")) {
      continue;
    }
    const href = rawHref.replace(/&amp;/g, "&");
    if (isSupportedUri(href)) {
      if (!seen.has(href)) {
        seen.add(href);
        uris.push(href);
      }
    } else if (/ankergames\.net\/(?:download|torrent|login)/i.test(href)) {
      hasAuthRequiredLinks = true;
    }
  }

  if (uris.length === 0 && pageUrl) {
    uris.push(pageUrl);
  }

  return {
    title,
    version,
    fileSize,
    uris,
    hasAuthRequiredLinks,
  };
};
