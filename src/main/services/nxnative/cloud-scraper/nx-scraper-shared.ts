export const TITLE_ID_REGEX = /\b((?:0100|0400)[0-9A-Fa-f]{12})\b/i;

export const KNOWN_SWITCH_HOSTS = [
  "blueroms.ws",
  "romshq.com",
  "nswpedia.com",
  "nsw2u.",
  "ziperto.",
  "nxbrew.",
  "eggnsemulator.",
  "mediafire.com",
  "drive.google.com",
];

export const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  Accept:
    "text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8",
};

export const INTERSTITIAL_TITLE_REGEX =
  /<title>\s*(?:just a moment|attention required|checking your browser|security check|ddos-guard)/i;

export function isCaptchaOrChallengeResponse(status: number, body: string): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  if (INTERSTITIAL_TITLE_REGEX.test(body)) return true;
  return false;
}

export function resolveCandidateUrl(raw: string, baseUrl: string): string {
  if (
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("magnet:")
  ) {
    return raw;
  }
  try {
    return new URL(raw, baseUrl).toString();
  } catch {
    return raw;
  }
}

export type ResolvedSwitchDownloadLink =
  | { ok: true; url: string; allCandidates?: string[] }
  | { ok: false; fallbackBrowser: boolean; reason: string; url: string };
