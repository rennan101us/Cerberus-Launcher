import {
  getSteamAssetsDirect,
  getSteamDetailsDirect,
  searchSteamDirect,
} from "./direct-catalog-fallback.js";
import type {
  CatalogCacheAdapter,
  CatalogCacheEntry,
  CatalogGameAssets,
  CatalogGameDetails,
  CatalogSearchItem,
  CerberusCatalogOptions,
} from "./types.js";

const TTL_MS = {
  search: 6 * 60 * 60 * 1000, // 6h
  details: 7 * 24 * 60 * 60 * 1000, // 7d
  assets: 14 * 24 * 60 * 60 * 1000, // 14d
};

class InMemoryCatalogCache implements CatalogCacheAdapter {
  private readonly store = new Map<string, CatalogCacheEntry<unknown>>();

  async get<T>(key: string): Promise<CatalogCacheEntry<T> | null> {
    return (this.store.get(key) as CatalogCacheEntry<T> | undefined) ?? null;
  }

  async set<T>(key: string, entry: CatalogCacheEntry<T>): Promise<void> {
    this.store.set(key, entry);
  }
}

export class CerberusCatalogApi {
  private readonly workerBaseUrl: string;
  private readonly cache: CatalogCacheAdapter;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly circuitBreakerCooldownMs: number;
  private readonly now: () => number;
  private circuitOpenUntil = 0;

  constructor(options: CerberusCatalogOptions = {}) {
    const envUrl =
      typeof process !== "undefined"
        ? process.env.MAIN_VITE_CERBERUS_CATALOG_URL
        : undefined;

    this.workerBaseUrl = (options.workerBaseUrl ?? envUrl ?? "")
      .trim()
      .replace(/\/+$/, "");
    this.cache = options.cache ?? new InMemoryCatalogCache();
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.circuitBreakerCooldownMs =
      options.circuitBreakerCooldownMs ?? 10 * 60 * 1000;
    this.now = options.now ?? (() => Date.now());
  }

  public isCircuitOpen(): boolean {
    return this.now() < this.circuitOpenUntil;
  }

  private openCircuit(): void {
    this.circuitOpenUntil = this.now() + this.circuitBreakerCooldownMs;
  }

  private async readCache<T>(key: string): Promise<T | null> {
    const entry = await this.cache.get<T>(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) return null;
    return entry.value;
  }

  private async writeCache<T>(
    key: string,
    value: T,
    ttlMs: number
  ): Promise<void> {
    await this.cache.set(key, {
      value,
      expiresAt: this.now() + ttlMs,
    });
  }

  private async fetchFromWorker<T>(path: string): Promise<T | null> {
    if (!this.workerBaseUrl || this.isCircuitOpen()) {
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await this.fetchImpl(`${this.workerBaseUrl}${path}`, {
        headers: { "User-Agent": "CerberusLauncher/1.0" },
        signal: controller.signal,
      });

      if (res.status === 429 || res.status >= 500) {
        this.openCircuit();
        return null;
      }

      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      this.openCircuit();
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  public async searchSteam(query: string): Promise<CatalogSearchItem[]> {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];

    const cacheKey = `search:steam:${normalized}`;
    const cached = await this.readCache<CatalogSearchItem[]>(cacheKey);
    if (cached) return cached;

    const workerRes = await this.fetchFromWorker<{
      items?: CatalogSearchItem[];
    }>(`/v1/search?q=${encodeURIComponent(normalized)}`);

    const items =
      workerRes?.items ?? (await searchSteamDirect(normalized, this.fetchImpl));

    await this.writeCache(cacheKey, items, TTL_MS.search);
    return items;
  }

  public async getSteamDetails(
    objectId: string
  ): Promise<CatalogGameDetails | null> {
    const cacheKey = `details:steam:${objectId}`;
    const cached = await this.readCache<CatalogGameDetails>(cacheKey);
    if (cached) return cached;

    const workerRes = await this.fetchFromWorker<CatalogGameDetails>(
      `/v1/games/steam/${encodeURIComponent(objectId)}`
    );

    const details =
      workerRes ?? (await getSteamDetailsDirect(objectId, this.fetchImpl));

    if (details) {
      await this.writeCache(cacheKey, details, TTL_MS.details);
    }
    return details;
  }

  public async getSteamAssets(objectId: string): Promise<CatalogGameAssets> {
    const cacheKey = `assets:steam:${objectId}`;
    const cached = await this.readCache<CatalogGameAssets>(cacheKey);
    if (cached) return cached;

    const workerRes = await this.fetchFromWorker<CatalogGameAssets>(
      `/v1/games/steam/${encodeURIComponent(objectId)}/assets`
    );

    const assets = workerRes ?? getSteamAssetsDirect(objectId);
    await this.writeCache(cacheKey, assets, TTL_MS.assets);
    return assets;
  }
}

export const cerberusCatalogApi = new CerberusCatalogApi();
