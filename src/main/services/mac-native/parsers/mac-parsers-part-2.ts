import type { MacNativeDownloadOption } from "@types";
import {
  normalizeRussianSize,
  decodeHtmlEntities,
  stripHtmlTags,
  resolveUrl,
  splitTitleAndVersion,
  normalizeMacNativeTitle,
  pickBestSrcFromImgTag,
} from "./mac-parsers-part-1";
import type { ParsedMacNativeCard } from "./mac-parsers-part-1";

export function parseAppstorrentDetailHtml(
  html: string,
  detailUrl: string,
  gameTitle: string
): {
  summary: string | null;
  fileSize: string | null;
  options: MacNativeDownloadOption[];
} {
  const options: MacNativeDownloadOption[] = [];
  const seen = new Set<string>();

  const sizeBtnMatch =
    /<button[^>]*class="[^"]*big green[^"]*"[^>]*>[\s\S]*?\(([^)]+)\)/i.exec(
      html
    );
  const fileSize = normalizeRussianSize(sizeBtnMatch?.[1] ?? null);

  const metaDescMatch = /<meta\s+name="description"\s+content="([^"]+)"/i.exec(
    html
  );
  const summary = metaDescMatch ? decodeHtmlEntities(metaDescMatch[1]) : null;

  const listLinkMatch = /<div\s+class="list_link"[^>]*>([\s\S]*?)<\/div>/i.exec(
    html
  );
  const searchRegion = listLinkMatch ? listLinkMatch[1] : html;

  const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = linkRegex.exec(searchRegion)) !== null) {
    const rawHref = decodeHtmlEntities(m[1]).trim();
    const label = stripHtmlTags(m[2]);
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("/"))
      continue;
    if (seen.has(rawHref)) continue;

    const lower = rawHref.toLowerCase();
    const isDirectFile =
      /\.(dmg|pkg|iso|zip|7z|rar)(\?|$)/i.test(lower) &&
      !lower.includes("mediafire.com/file/") &&
      !lower.includes("cloud.mail.ru");
    const isMediafire = lower.includes("mediafire.com/");
    const isTorrent =
      lower.startsWith("magnet:") || /\.torrent(\?|$)/i.test(lower);
    const isMailRu = lower.includes("cloud.mail.ru/");
    const isOtherHoster =
      lower.includes("gofile.io/") ||
      lower.includes("pixeldrain.com/") ||
      lower.includes("mega.nz/");

    if (
      !isDirectFile &&
      !isMediafire &&
      !isTorrent &&
      !isMailRu &&
      !isOtherHoster
    ) {
      continue;
    }
    seen.add(rawHref);

    let hoster = "Link Direto";
    if (isTorrent) hoster = "Torrent";
    else if (isDirectFile) hoster = "Direct CDN";
    else if (isMediafire) hoster = "MediaFire";
    else if (isMailRu) hoster = "Mail.ru Cloud";
    else if (lower.includes("gofile.io")) hoster = "Gofile";
    else if (lower.includes("pixeldrain.com")) hoster = "Pixeldrain";
    else if (lower.includes("mega.nz")) hoster = "MEGA";

    idx += 1;
    options.push({
      id: `appstorrent-${idx}-${Buffer.from(rawHref).toString("base64url").slice(0, 14)}`,
      title: `${gameTitle} (${hoster}${label && label.length < 36 && !/[а-яА-Я]/.test(label) ? ` · ${label}` : ""})`,
      source: "appstorrent",
      sourceLabel: "Appstorrent",
      url: rawHref,
      hoster,
      fileSize,
      isTorrent,
      detailUrl,
    });
  }

  // Sort: Direct CDN -> MediaFire -> Torrent -> Gofile/Pixeldrain -> Mail.ru
  const priority = (h: string): number => {
    if (h === "Direct CDN") return 1;
    if (h === "MediaFire") return 2;
    if (h === "Torrent") return 3;
    if (h === "Gofile" || h === "Pixeldrain") return 4;
    return 5;
  };
  options.sort((a, b) => priority(a.hoster) - priority(b.hoster));

  return { summary, fileSize, options };
}

export function parseTorrentMacListingHtml(
  html: string,
  baseUrl = ""
): ParsedMacNativeCard[] {
  const BASE = baseUrl;
  const results: ParsedMacNativeCard[] = [];
  const seen = new Set<string>();

  const articleRegex =
    /<article[^>]*class="[^"]*post[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
  let match: RegExpExecArray | null;

  while ((match = articleRegex.exec(html)) !== null) {
    const block = match[1];
    const titleAnchor =
      /<h2[^>]*class="[^"]*post-title[^"]*"[^>]*>\s*<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(
        block
      );
    if (!titleAnchor) continue;

    const detailUrl = resolveUrl(BASE, titleAnchor[1]);
    const rawTitle = stripHtmlTags(titleAnchor[2]);
    if (!detailUrl || !rawTitle || seen.has(detailUrl)) continue;
    seen.add(detailUrl);

    const { title, version } = splitTitleAndVersion(rawTitle);
    const normalizedTitle = normalizeMacNativeTitle(title);
    if (!normalizedTitle) continue;

    const imgMatch =
      /<img[^>]+wp-post-image[^>]*>/i.exec(block) || /<img[^>]+>/i.exec(block);
    const coverUrl = imgMatch ? pickBestSrcFromImgTag(imgMatch[0], BASE) : null;

    const timeMatch = /<time[^>]+datetime=["']([^"']+)["']/i.exec(block);
    const publishedAt = timeMatch ? timeMatch[1] : null;

    const summaryMatch =
      /<section[^>]*class="[^"]*post_content[^"]*"[^>]*>([\s\S]*?)<\/section>/i.exec(
        block
      );
    const summary = summaryMatch ? stripHtmlTags(summaryMatch[1]) : null;

    results.push({
      source: "torrentmac",
      sourceLabel: "TorrentMac",
      title,
      normalizedTitle,
      version,
      detailUrl,
      coverUrl,
      iconUrl: coverUrl,
      fileSize: null,
      publishedAt,
      summary,
    });
  }

  return results;
}

export function parseTorrentMacDetailHtml(
  html: string,
  detailUrl: string,
  gameTitle: string
): {
  summary: string | null;
  fileSize: string | null;
  options: MacNativeDownloadOption[];
} {
  let BASE = "";
  try {
    BASE = new URL(detailUrl).origin;
  } catch {
    BASE = "";
  }
  const options: MacNativeDownloadOption[] = [];
  const seen = new Set<string>();

  const articleMatch = /<article[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  const body = articleMatch ? articleMatch[1] : html;

  const sizeMatch =
    /(?:Size|File\s*Size|Tamanho)\s*[:：]?\s*(\d+(?:\.\d+)?\s*(?:TB|GB|MB))/i.exec(
      stripHtmlTags(body)
    );
  const fileSize = sizeMatch ? sizeMatch[1].toUpperCase() : null;

  const metaDescMatch = /<meta\s+name="description"\s+content="([^"]+)"/i.exec(
    html
  );
  const summary = metaDescMatch ? decodeHtmlEntities(metaDescMatch[1]) : null;

  const linkRegex = /href=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = linkRegex.exec(body)) !== null) {
    const rawHref = decodeHtmlEntities(m[1]).trim();
    if (!rawHref) continue;
    const lower = rawHref.toLowerCase();
    const isMagnet = lower.startsWith("magnet:");
    const isTorrentFile = /\.torrent(\?|$)/i.test(lower);
    if (!isMagnet && !isTorrentFile) continue;

    const fullUrl = isMagnet ? rawHref : resolveUrl(BASE, rawHref);
    if (!fullUrl || seen.has(fullUrl)) continue;
    seen.add(fullUrl);

    idx += 1;
    options.push({
      id: `torrentmac-${idx}-${Buffer.from(fullUrl).toString("base64url").slice(0, 14)}`,
      title: `${gameTitle} (TorrentMac · ${isMagnet ? "Magnet" : ".torrent"})`,
      source: "torrentmac",
      sourceLabel: "TorrentMac",
      url: fullUrl,
      hoster: isMagnet ? "Magnet" : "Torrent (.torrent)",
      fileSize,
      isTorrent: true,
      detailUrl,
    });
  }

  return { summary, fileSize, options };
}
