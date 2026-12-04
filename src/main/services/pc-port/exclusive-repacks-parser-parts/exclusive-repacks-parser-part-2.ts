import {
  EXCLUSIVE_REPACKS_DEFAULT_INDEX_URL,
  extractArticleHtml,
  decodeHtmlEntities,
  IGNORED_INDEX_PATH_PATTERNS,
  canonicalizePostUrl,
  stripHtmlToText,
  cleanPortDisplayTitle,
  classifyPcPortEntry,
  extractPortVersion,
  extractPortFileSize,
  isCerberusSupportedDownloadUri,
  NON_DOWNLOAD_HOST_PATTERNS,
  createPcPortEntryId,
  normalizePcPortTitle,
} from "./exclusive-repacks-parser-part-1";
import type {
  ExclusiveRepacksIndexItem,
  ParsedExclusiveRepacksPost,
} from "./exclusive-repacks-parser-part-1";

export function parseExclusiveRepacksIndexHtml(
  html: string,
  baseUrl = EXCLUSIVE_REPACKS_DEFAULT_INDEX_URL
): ExclusiveRepacksIndexItem[] {
  const scope = extractArticleHtml(html);
  const results: ExclusiveRepacksIndexItem[] = [];
  const seen = new Set<string>();

  const anchorRegex = /<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of scope.matchAll(anchorRegex)) {
    const rawHref = match[1]?.trim();
    if (!rawHref) continue;

    let resolved: URL;
    try {
      resolved = new URL(decodeHtmlEntities(rawHref), baseUrl);
    } catch {
      continue;
    }

    let expectedHost = "";
    try {
      expectedHost = new URL(baseUrl).hostname.toLowerCase();
    } catch {
      expectedHost = "";
    }
    if (
      expectedHost &&
      !resolved.hostname.toLowerCase().includes(expectedHost)
    ) {
      continue;
    }

    if (
      IGNORED_INDEX_PATH_PATTERNS.some((pattern) =>
        pattern.test(resolved.pathname)
      )
    ) {
      continue;
    }

    // Standard dated WordPress post URLs use /YYYY/MM/DD/slug/
    if (!/^\/\d{4}\/\d{2}\/\d{2}\/[^/]+/i.test(resolved.pathname)) {
      continue;
    }

    const canonicalPostUrl = canonicalizePostUrl(resolved.toString());
    if (seen.has(canonicalPostUrl)) continue;

    const title = stripHtmlToText(match[2] ?? "");
    if (!title || title.length < 2) continue;

    seen.add(canonicalPostUrl);
    results.push({
      title,
      postUrl: resolved.toString(),
      canonicalPostUrl,
    });
  }

  return results;
}

export function extractCoverUrlFromPostHtml(
  html: string,
  articleHtml: string
): string | null {
  const ogMatch = html.match(
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
  );
  if (ogMatch?.[1]) return decodeHtmlEntities(ogMatch[1].trim());

  const imgRegex = /<img[^>]+src=["'](https?:\/\/[^"']+)["']/gi;
  for (const match of articleHtml.matchAll(imgRegex)) {
    const src = decodeHtmlEntities(match[1].trim());
    if (/emoji|icon|logo|cropped-105|wp-includes|gravatar/i.test(src)) {
      continue;
    }
    return src;
  }
  return null;
}

export function parseExclusiveRepacksPostHtml(
  html: string,
  postUrl: string,
  fallbackTitle: string
): ParsedExclusiveRepacksPost {
  const canonicalUrl = canonicalizePostUrl(postUrl);
  const articleHtml = extractArticleHtml(html);

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const rawTitle = h1Match ? stripHtmlToText(h1Match[1]) : fallbackTitle;
  const title = cleanPortDisplayTitle(rawTitle || fallbackTitle);

  const plainText = stripHtmlToText(articleHtml);
  const { isPcPort, signals } = classifyPcPortEntry(rawTitle, plainText);
  const version = extractPortVersion(rawTitle) ?? extractPortVersion(plainText);
  const fileSize = extractPortFileSize(plainText);
  const coverUrl = extractCoverUrlFromPostHtml(html, articleHtml);

  const compatibleUris: string[] = [];
  const externalUris: string[] = [];
  const seenUris = new Set<string>();

  const hrefRegex = /href=["']([^"']+)["']/gi;
  for (const match of articleHtml.matchAll(hrefRegex)) {
    const rawHref = match[1]?.trim();
    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      rawHref.startsWith("javascript:")
    ) {
      continue;
    }
    const uri = decodeHtmlEntities(rawHref);
    if (
      !uri.startsWith("http://") &&
      !uri.startsWith("https://") &&
      !uri.startsWith("magnet:")
    ) {
      continue;
    }
    if (seenUris.has(uri)) continue;
    seenUris.add(uri);

    if (isCerberusSupportedDownloadUri(uri)) {
      compatibleUris.push(uri);
    } else if (
      !NON_DOWNLOAD_HOST_PATTERNS.some((pattern) => pattern.test(uri))
    ) {
      externalUris.push(uri);
    }
  }

  return {
    id: createPcPortEntryId(canonicalUrl),
    postUrl: canonicalUrl,
    title,
    rawTitle: rawTitle || fallbackTitle,
    normalizedTitle: normalizePcPortTitle(title),
    version,
    fileSize,
    coverUrl,
    compatibleUris,
    externalUris,
    isPcPort,
    portSignals: signals,
  };
}
