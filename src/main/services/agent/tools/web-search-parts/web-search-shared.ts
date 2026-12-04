export interface WebSearchResult {
  title: string;
  snippet: string;
  url: string;
  source?: string;
  publishedAt?: string;
}

export interface CacheEntry {
  timestamp: number;
  results: WebSearchResult[];
}

export const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;

export const SOURCE_TIMEOUT_MS = 3500;

export const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
