import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { app } from "electron";
import { logger } from "@main/services/logger";

export interface ExternalProviderMacPageGroup {
  source: string;
  sourceLabel: string;
  baseUrl: string;
  htmls: string[];
}

export interface ExternalProviderPcPortConfig {
  indexUrl: string;
  indexHost: string;
  supportedUriPrefixes: string[];
}

export interface ExternalProviderAudioCandidate {
  title: string;
  magnetUri: string;
  infoHash: string;
  seeders: number;
  leechers: number;
  sizeBytes: number;
  formatHint: "FLAC" | "WAV" | "M4A" | "MP3" | "OPUS" | "OGG" | "UNKNOWN";
  bitrateKbps?: number;
  indexerId: string;
}

export interface ExternalProviderModule {
  id?: string;
  version?: string;
  capabilities?: string[];
  getLatest?: () => Promise<any[]>;
  getTrending?: (period?: string) => Promise<any[]>;
  search?: (query: string) => Promise<Array<{ title: string; postUrl: string }>>;
  extractLinks?: (postUrl: string) => Promise<any[]>;
  fetchMacNativePages?: () => Promise<ExternalProviderMacPageGroup[]>;
  searchMacNativePages?: (
    query: string
  ) => Promise<ExternalProviderMacPageGroup[]>;
  getPcPortConfig?: () => ExternalProviderPcPortConfig | null;
  searchAudioTorrents?: (
    query: string,
    genreHint?: string
  ) => Promise<ExternalProviderAudioCandidate[]>;
}

export interface ExternalProviderStatus {
  hasProvider: boolean;
  hasManifest: boolean;
  providerFiles: string[];
  capabilities: string[];
}

const nodeRequire = createRequire(__filename);

class ExternalProviderServiceImpl {
  private loadedModules: Array<{ file: string; mod: ExternalProviderModule }> =
    [];
  private initialized = false;

  public getProvidersDir(): string {
    try {
      return path.join(app.getPath("userData"), "providers");
    } catch {
      return path.resolve(process.cwd(), "providers");
    }
  }

  public getManifestPath(): string {
    if (process.env.CERBERUS_MANIFEST_PATH) {
      return process.env.CERBERUS_MANIFEST_PATH;
    }
    try {
      return path.join(app.getPath("userData"), "cerberus-master-manifest.json");
    } catch {
      return path.resolve(process.cwd(), "cerberus-master-manifest.json");
    }
  }

  public ensureLoaded(): void {
    if (!this.initialized) {
      this.reloadProviders();
    }
  }

  public reloadProviders(): ExternalProviderStatus {
    this.initialized = true;
    const dir = this.getProvidersDir();
    this.loadedModules = [];

    if (fs.existsSync(dir)) {
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".cjs"))
        .sort();

      for (const file of files) {
        const fullPath = path.join(dir, file);
        try {
          const resolved = nodeRequire.resolve(fullPath);
          delete nodeRequire.cache[resolved];
          const mod = nodeRequire(fullPath) as ExternalProviderModule;
          if (mod && typeof mod === "object") {
            this.loadedModules.push({ file, mod });
          }
        } catch (err) {
          logger.error(`[ExternalProviderService] Failed to load ${file}:`, err);
        }
      }
    }

    return this.getStatus();
  }

  public getStatus(): ExternalProviderStatus {
    this.ensureLoaded();
    const capabilities = new Set<string>();
    for (const { mod } of this.loadedModules) {
      if (Array.isArray(mod.capabilities)) {
        for (const cap of mod.capabilities) capabilities.add(cap);
      }
      if (typeof mod.getLatest === "function") capabilities.add("feeds");
      if (typeof mod.fetchMacNativePages === "function")
        capabilities.add("mac-native");
      if (typeof mod.getPcPortConfig === "function")
        capabilities.add("pc-port");
      if (typeof mod.searchAudioTorrents === "function")
        capabilities.add("audio-torrents");
    }

    return {
      hasProvider: this.loadedModules.length > 0,
      hasManifest: fs.existsSync(this.getManifestPath()),
      providerFiles: this.loadedModules.map((m) => m.file),
      capabilities: Array.from(capabilities),
    };
  }

  public async getLatestFeed(): Promise<any[]> {
    this.ensureLoaded();
    for (const { mod } of this.loadedModules) {
      if (typeof mod.getLatest === "function") {
        try {
          const items = await mod.getLatest();
          if (Array.isArray(items) && items.length > 0) return items;
        } catch (err) {
          logger.warn("[ExternalProviderService] getLatest failed:", err);
        }
      }
    }
    return [];
  }

  public async getTrendingFeed(period?: string): Promise<any[]> {
    this.ensureLoaded();
    for (const { mod } of this.loadedModules) {
      if (typeof mod.getTrending === "function") {
        try {
          const items = await mod.getTrending(period);
          if (Array.isArray(items) && items.length > 0) return items;
        } catch (err) {
          logger.warn("[ExternalProviderService] getTrending failed:", err);
        }
      }
    }
    return [];
  }

  public async searchFeed(
    query: string
  ): Promise<Array<{ title: string; postUrl: string }>> {
    this.ensureLoaded();
    for (const { mod } of this.loadedModules) {
      if (typeof mod.search === "function") {
        try {
          const items = await mod.search(query);
          if (Array.isArray(items) && items.length > 0) return items;
        } catch (err) {
          logger.warn("[ExternalProviderService] search failed:", err);
        }
      }
    }
    return [];
  }

  public async extractLinks(postUrl: string): Promise<any[]> {
    this.ensureLoaded();
    for (const { mod } of this.loadedModules) {
      if (typeof mod.extractLinks === "function") {
        try {
          const links = await mod.extractLinks(postUrl);
          if (Array.isArray(links) && links.length > 0) return links;
        } catch (err) {
          logger.warn("[ExternalProviderService] extractLinks failed:", err);
        }
      }
    }
    return [];
  }

  public async fetchMacNativePages(): Promise<ExternalProviderMacPageGroup[]> {
    this.ensureLoaded();
    for (const { mod } of this.loadedModules) {
      if (typeof mod.fetchMacNativePages === "function") {
        try {
          const groups = await mod.fetchMacNativePages();
          if (Array.isArray(groups) && groups.length > 0) return groups;
        } catch (err) {
          logger.warn(
            "[ExternalProviderService] fetchMacNativePages failed:",
            err
          );
        }
      }
    }
    return [];
  }

  public async searchMacNativePages(
    query: string
  ): Promise<ExternalProviderMacPageGroup[]> {
    this.ensureLoaded();
    for (const { mod } of this.loadedModules) {
      if (typeof mod.searchMacNativePages === "function") {
        try {
          const groups = await mod.searchMacNativePages(query);
          if (Array.isArray(groups) && groups.length > 0) return groups;
        } catch (err) {
          logger.warn(
            "[ExternalProviderService] searchMacNativePages failed:",
            err
          );
        }
      }
    }
    return [];
  }

  public getPcPortConfig(): ExternalProviderPcPortConfig | null {
    this.ensureLoaded();
    for (const { mod } of this.loadedModules) {
      if (typeof mod.getPcPortConfig === "function") {
        try {
          const cfg = mod.getPcPortConfig();
          if (cfg && cfg.indexUrl) return cfg;
        } catch (err) {
          logger.warn("[ExternalProviderService] getPcPortConfig failed:", err);
        }
      }
    }
    return null;
  }

  public async searchAudioTorrents(
    query: string,
    genreHint?: string
  ): Promise<ExternalProviderAudioCandidate[]> {
    this.ensureLoaded();
    for (const { mod } of this.loadedModules) {
      if (typeof mod.searchAudioTorrents === "function") {
        try {
          const items = await mod.searchAudioTorrents(query, genreHint);
          if (Array.isArray(items) && items.length > 0) return items;
        } catch (err) {
          logger.warn(
            "[ExternalProviderService] searchAudioTorrents failed:",
            err
          );
        }
      }
    }
    return [];
  }
}

export const ExternalProviderService = new ExternalProviderServiceImpl();
