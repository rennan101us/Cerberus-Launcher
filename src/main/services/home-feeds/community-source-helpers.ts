export interface SkidrowWpPost {
  id: number;
  date: string;
  link: string;
  title?: { rendered?: string };
  content?: { rendered?: string };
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

const isSupportedDirectUri = (uri: string): boolean =>
  SUPPORTED_DIRECT_PREFIXES.some((prefix) => uri.startsWith(prefix));

const normalizeTitle = (value: string): string =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const isSkidrowCodexUrl = (url?: string | null): boolean =>
  typeof url === "string" && url.toLowerCase().includes("skidrowcodex");

export const isSkidrowCodexSource = (
  source?: { url?: string | null; name?: string | null } | null
): boolean =>
  Boolean(
    source &&
      (isSkidrowCodexUrl(source.url) ||
        source.name?.toLowerCase().includes("skidrowcodex"))
  );

export const decodeHtmlEntities = (value: string): string =>
  value
    .replace(/&#8211;/g, "-")
    .replace(/&#8217;/g, "'")
    .replace(/&#038;|&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/<[^>]+>/g, "")
    .trim();

export const cleanSkidrowReleaseTitle = (rawTitle: string): string =>
  decodeHtmlEntities(rawTitle)
    .replace(/^Protected:\s*/i, "")
    .replace(
      /\s*[-–]\s*(?:RUNE|CODEX|EMPRESS|GOLDBERG|TENOKE|SKIDROW|FLT|CPY|P2P|DODI|FITGIRL|GOG|ELAMIGOS|RAZOR1911|CHRONOS|DOGE|DARKSIDERS|PLAZA|HOODLUM|RELOADED).*$/i,
      ""
    )
    .replace(/\s*\+.*$/i, "")
    .replace(/\s+(?:Update|Hotfix|DLC|Build)\b.*$/i, "")
    .replace(/\s+v?\d+(?:\.\d+)+\b.*$/i, "")
    .trim();

export const extractSteamAppIdFromHtml = (html: string): string | null => {
  const match = html.match(/store\.steampowered\.com\/app\/(\d+)/i);
  return match?.[1] ?? null;
};

export const extractFirstImageFromHtml = (html: string): string | null => {
  const match = html.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  return match?.[1] ?? null;
};

export const extractFileSizeFromHtml = (html: string): string | null => {
  const plain = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const match = plain.match(
    /(?:Size|File\s*Size|Release\s*Size)\s*[:\-]\s*([\d.,]+\s*(?:GB|MB|TB|GiB|MiB))/i
  );
  return match ? match[1].trim() : null;
};

export const extractDownloadUrisFromHtml = (
  html: string,
  postUrl: string
): { directUris: string[]; hasProtectedLinks: boolean } => {
  const directUris: string[] = [];
  const seen = new Set<string>();
  let hasProtectedLinks = false;

  const hrefRegex = /href=["']([^"']+)["']/gi;
  for (const match of html.matchAll(hrefRegex)) {
    const rawHref = match[1]?.trim();
    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      rawHref.startsWith("javascript:")
    ) {
      continue;
    }

    const href = rawHref.replace(/&amp;/g, "&");
    if (isSupportedDirectUri(href)) {
      if (!seen.has(href)) {
        seen.add(href);
        directUris.push(href);
      }
    } else if (/fileguard\.cc|filecrypt\.cc/i.test(href)) {
      hasProtectedLinks = true;
    }
  }

  if (directUris.length === 0 && hasProtectedLinks && postUrl) {
    directUris.push(postUrl);
  }

  return { directUris, hasProtectedLinks };
};

export const postMatchesGame = (
  post: SkidrowWpPost,
  gameTitle: string,
  objectId?: string,
  shop?: string
): boolean => {
  const html = post.content?.rendered ?? "";

  if (shop === "steam" && objectId) {
    const steamAppRegex = new RegExp(
      `store\\.steampowered\\.com\\/app\\/${objectId}(?:\\/|["'?#\\s]|$)`,
      "i"
    );
    if (steamAppRegex.test(html)) {
      return true;
    }
  }

  const normalizedGame = normalizeTitle(gameTitle);
  const rawTitle = post.title?.rendered ?? "";
  const normalizedPost = normalizeTitle(cleanSkidrowReleaseTitle(rawTitle));
  if (!normalizedGame || !normalizedPost) return false;

  if (
    normalizedPost === normalizedGame ||
    normalizedPost.startsWith(`${normalizedGame} `)
  ) {
    return true;
  }

  return false;
};
