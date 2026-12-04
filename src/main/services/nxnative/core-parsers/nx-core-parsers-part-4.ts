export function extractPortalSlugCandidates(urlOrPath: string): string[] {
  let decoded = urlOrPath;
  try {
    decoded = decodeURIComponent(urlOrPath);
  } catch {
    // ignore invalid URI encoding
  }
  const cleanPath = decoded.split(/[?#]/)[0];
  const lastSegment =
    cleanPath
      .split("/")
      .filter(Boolean)
      .pop()
      ?.replace(/\.(html?|php|nsp|xci|nsz|nup|zip|rar|7z)$/i, "") || "";
  if (!lastSegment) return [];

  const stripFormatSuffixes = (s: string) =>
    s
      .replace(
        /[-_]+(?:switch[-_]?2|nintendo[-_]?switch(?:[-_]?2)?|nsp|xci|nsz|nup|rom|roms|free|download)(?:[-_]+\d+[a-z]?)?$/gi,
        ""
      )
      .replace(/[-_]+(?:p\d+|x\d+[a-z]*|\d+[a-z])$/i, "");

  const base1 = stripFormatSuffixes(lastSegment)
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // RomsHQ & NSWPedia frequently append a numeric deduplication ID (-1, -2, -6, -9, -64)
  const base2 = stripFormatSuffixes(lastSegment)
    .replace(/[-_]+\d+[a-z]?$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const base3 = lastSegment
    .replace(/[-_]+/g, " ")
    .replace(/\b(?:nsp|xci|nsz|nup|rom|roms|switch2|switch)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const out: string[] = [];
  for (const cand of [base1, base2, base3]) {
    if (cand && !out.includes(cand)) {
      out.push(cand);
    }
  }
  return out;
}

export function extractBlueRomsDownloadPath(html: string): string | null {
  const match =
    /href=["']((?:https?:\/\/(?:www\.)?blueroms\.ws)?\/download\/[^"']+)["']/i.exec(
      html
    );
  return match?.[1] ?? null;
}

export function decodeBlueRomsDataLink(html: string): string | null {
  const match = /data-link=["']([^"']+)["']/i.exec(html);
  if (!match?.[1]) return null;
  try {
    const decoded = Buffer.from(match[1].trim(), "base64")
      .toString("utf8")
      .trim();
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

export function extractNswpediaDownloadLinks(
  html: string,
  baseUrl = "https://nswpedia.com"
): {
  downloadPages: string[];
  directLinks: string[];
  downloadListPages: string[];
} {
  const downloadPages: string[] = [];
  const directLinks: string[] = [];
  const downloadListPages: string[] = [];

  const resolveUrl = (raw: string): string => {
    const cleaned = raw.replace(/&amp;/g, "&").trim();
    if (
      cleaned.startsWith("http://") ||
      cleaned.startsWith("https://") ||
      cleaned.startsWith("magnet:")
    ) {
      return cleaned;
    }
    try {
      return new URL(cleaned, baseUrl).toString();
    } catch {
      return cleaned;
    }
  };

  const pageRe =
    /href=["']((?:https?:\/\/(?:www\.)?nswpedia\.com)?\/download(?:_list)?\/[^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = pageRe.exec(html)) !== null) {
    const u = resolveUrl(m[1]);
    if (u.includes("/download_list")) {
      if (!downloadListPages.includes(u)) downloadListPages.push(u);
    } else if (!downloadPages.includes(u)) {
      downloadPages.push(u);
    }
  }

  const directRe = /id=["']download-link["'][^>]*href=["']([^"']+)["']/gi;
  while ((m = directRe.exec(html)) !== null) {
    const u = resolveUrl(m[1]);
    if (u && !directLinks.includes(u)) directLinks.push(u);
  }
  const directAltRe = /href=["']([^"']+)["'][^>]*id=["']download-link["']/gi;
  while ((m = directAltRe.exec(html)) !== null) {
    const u = resolveUrl(m[1]);
    if (u && !directLinks.includes(u)) directLinks.push(u);
  }

  return { downloadPages, directLinks, downloadListPages };
}

export const FREE_DIRECT_HOSTER_SNIPPETS = [
  "filekeeper.net",
  "gofile.io",
  "pixeldrain.com",
  "mediafire.com",
  "fuckingfast.co",
  "rootz.so",
  "archive.org",
  "drive.google.com",
];

export const API_SUPPORTED_GATED_HOSTERS = ["datanodes.to", "vikingfile.com"];

export const SLOW_GATED_HOSTERS = ["1fichier.com"];

export const SUPPORTED_HOSTER_SNIPPETS = [
  ...FREE_DIRECT_HOSTER_SNIPPETS,
  ...API_SUPPORTED_GATED_HOSTERS,
  ...SLOW_GATED_HOSTERS,
];
