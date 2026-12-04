import { net } from "electron";
import type { MacCompatibilityRating } from "@types";

export const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const FETCH_TIMEOUT_MS = 12_000;

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

export interface MacGamingDbSearchItem {
  ref: string;
  source: string;
  name: string;
  slug: string;
  releaseYear?: number | null;
}

export const normalizeTitle = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[™®©:!?'".,\-_/()[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const toWikiSlug = (title: string): string =>
  title.trim().replace(/\s+/g, "_");

export const fetchTextWithTimeout = async (
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<string | null> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await net.fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });

    if (!response.ok) return null;
    const text = await response.text();
    if (
      text.includes("Just a moment...") &&
      text.includes("challenges.cloudflare.com")
    ) {
      return null;
    }
    return text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

export const fetchJsonWithTimeout = async <T>(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<T | null> => {
  const text = await fetchTextWithTimeout(url, timeoutMs);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
};

export const parseRatingLabel = (
  raw?: string | null
): MacCompatibilityRating => {
  if (!raw) return "UNKNOWN";
  const upper = raw.toUpperCase().replace(/\s+/g, "_");
  if (
    upper.includes("PERFECT") ||
    upper.includes("PLATINUM") ||
    upper.includes("EXCELLENT")
  ) {
    return "PERFECT";
  }
  if (upper.includes("VERY_GOOD") || upper.includes("GOLD")) {
    return "VERY_GOOD";
  }
  if (upper.includes("GOOD") || upper.includes("SILVER")) {
    return "GOOD";
  }
  if (upper.includes("PLAYABLE") || upper.includes("BRONZE")) {
    return "PLAYABLE";
  }
  if (
    upper.includes("UNPLAYABLE") ||
    upper.includes("GARBAGE") ||
    upper.includes("BROKEN") ||
    upper.includes("DOES_NOT_RUN")
  ) {
    return "UNPLAYABLE";
  }
  return "UNKNOWN";
};

export const extractRscStream = (html: string): string => {
  const chunks: string[] = [];
  const regex = /\.rsc\.push\(("[\s\S]*?")\)\s*<\/script>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      if (typeof parsed === "string") {
        chunks.push(parsed);
      }
    } catch {
      // Ignore malformed chunk
    }
  }
  return chunks.join("");
};

export const parseRscLines = (rsc: string): Map<string, string> => {
  const map = new Map<string, string>();
  const lines = rsc.split("\n");
  for (const line of lines) {
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0 || colonIdx > 8) continue;
    const key = line.slice(0, colonIdx);
    const val = line.slice(colonIdx + 1);
    map.set(key, val);
  }
  return map;
};

export const resolveRscTextValue = (
  val: string,
  lineMap: Map<string, string>
): string => {
  if (val.startsWith("$") && val.length <= 10) {
    const refKey = val.replace(/^\$L?/, "");
    const target = lineMap.get(refKey);
    if (target) {
      const tMatch = target.match(/^T[0-9a-f]+,([\s\S]*)$/);
      if (tMatch) return tMatch[1];
      return target;
    }
  }
  return val;
};
