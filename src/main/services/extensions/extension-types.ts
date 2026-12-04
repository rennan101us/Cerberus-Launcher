export type ExtensionType = "feed" | "scraper" | "action" | "general";

export interface ExtensionManifest {
  id: string;
  name: string;
  version: string;
  type: ExtensionType;
  description?: string;
  author?: string;
}

export interface ExtensionHttpResult<T = any> {
  data: T;
  status: number;
  statusText?: string;
  headers: Record<string, string>;
}

export interface ExtensionHttpClient {
  get: <T = any>(
    url: string,
    options?: {
      headers?: Record<string, string>;
      timeout?: number;
      params?: Record<string, any>;
    }
  ) => Promise<ExtensionHttpResult<T>>;
  post: <T = any>(
    url: string,
    body?: any,
    options?: {
      headers?: Record<string, string>;
      timeout?: number;
    }
  ) => Promise<ExtensionHttpResult<T>>;
}

export interface ExtensionLogger {
  info: (message: string, ...args: any[]) => void;
  warn: (message: string, ...args: any[]) => void;
  error: (message: string, ...args: any[]) => void;
}

export interface ExtensionContext {
  http: ExtensionHttpClient;
  logger: ExtensionLogger;
  params?: Record<string, any>;
  env?: Record<string, string>;
}

export interface ExtensionBundlePayload {
  manifest: ExtensionManifest;
  code: string;
}

export interface ExtensionFeedItem {
  title: string;
  cleanTitle: string;
  link: string;
  pubDate?: string;
  imageUrl?: string;
  tags?: string[];
}

export interface ExtensionScraperLink {
  label: string;
  url: string;
  type: "torrent" | "direct" | "debrid" | "mirror";
}

export interface ExtensionScraperSearchResult {
  title: string;
  postUrl: string;
}

export interface ExtensionExports {
  getFeed?: (
    ctx: ExtensionContext,
    category?: string
  ) => Promise<ExtensionFeedItem[]>;
  search?: (
    ctx: ExtensionContext,
    query: string
  ) => Promise<ExtensionScraperSearchResult[]>;
  extractLinks?: (
    ctx: ExtensionContext,
    url: string
  ) => Promise<ExtensionScraperLink[]>;
  runAction?: (
    ctx: ExtensionContext,
    params?: Record<string, any>
  ) => Promise<any>;
  [key: string]: any;
}
