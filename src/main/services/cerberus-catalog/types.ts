export type CatalogShop = "steam" | "gog" | "epic";

export interface CatalogSearchItem {
  objectId: string;
  shop: CatalogShop;
  title: string;
  coverUrl: string | null;
  iconUrl: string | null;
}

export interface CatalogGameDetails {
  objectId: string;
  shop: CatalogShop;
  title: string;
  shortDescription: string;
  headerImage: string | null;
  developers: string[];
  publishers: string[];
  releaseDate: unknown;
  raw?: Record<string, unknown>;
}

export interface CatalogGameAssets {
  objectId: string;
  shop: CatalogShop;
  coverImageUrl: string | null;
  libraryHeroImageUrl: string | null;
  logoImageUrl: string | null;
}

export interface CatalogCacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface CatalogCacheAdapter {
  get<T>(key: string): Promise<CatalogCacheEntry<T> | null>;
  set<T>(key: string, entry: CatalogCacheEntry<T>): Promise<void>;
}

export interface CerberusCatalogOptions {
  workerBaseUrl?: string;
  cache?: CatalogCacheAdapter;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  circuitBreakerCooldownMs?: number;
  now?: () => number;
}
