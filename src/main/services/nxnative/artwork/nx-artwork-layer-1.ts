import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { AppLogHub } from "@main/services/app-log-hub";
import {
  baseApplicationTitleId,
  extractArtworkUrls,
  normalizeSwitchTitle,
} from "../nx-core-parsers";
import { NxPathsService } from "../nx-paths";
import { IMAGE_EXTS, MIN_VALID_IMAGE_BYTES } from "./nx-artwork-shared";
import type {
  ArtworkQuery,
  ParsedArtworkEntry,
  ArtworkDatabaseIndex,
  OnlineArtworkCacheRecord,
} from "./nx-artwork-shared";

export class NxArtworkServiceLayer1 {
  protected static dbPromise: Promise<ArtworkDatabaseIndex> | null = null;

  protected static normIndexPromise: Promise<Map<string, string>> | null = null;

  protected static onlineCache: Record<
    string,
    OnlineArtworkCacheRecord
  > | null = null;

  protected static readonly inFlightEnsures = new Set<string>();

  public static toLocalUrl(filePath: string): string {
    return `local:${encodeURI(filePath).replace(/#/g, "%23").replace(/\?/g, "%3F")}`;
  }

  public static clearCache(): void {
    this.dbPromise = null;
    this.normIndexPromise = null;
    this.onlineCache = null;
  }

  protected static sanitizeKey(value: string): string {
    const folded = normalizeSwitchTitle(value) || value;
    const cleaned = folded
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (cleaned.length > 0 && cleaned.length <= 64) return cleaned;
    return crypto.createHash("sha1").update(value).digest("hex").slice(0, 16);
  }

  protected static resolveCanonicalKey(query: ArtworkQuery): string | null {
    const rawTid = query.titleId?.trim().toUpperCase();
    if (rawTid) {
      return baseApplicationTitleId(rawTid) ?? rawTid;
    }
    const title = query.title?.trim();
    if (title) return this.sanitizeKey(title);
    const objId = query.objectId?.trim();
    if (objId) return this.sanitizeKey(objId);
    return null;
  }

  protected static isUsableFile(filePath: string): boolean {
    try {
      const stat = fs.statSync(filePath);
      return stat.isFile() && stat.size > MIN_VALID_IMAGE_BYTES;
    } catch {
      return false;
    }
  }

  public static async loadArtworkDatabase(): Promise<ArtworkDatabaseIndex> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = (async () => {
      const byTid = new Map<string, ParsedArtworkEntry>();
      const byFoldedName = new Map<string, ParsedArtworkEntry>();
      const entries: ParsedArtworkEntry[] = [];

      const searchDirs = await NxPathsService.getArtworkSearchDirectories();
      const candidates: string[] = [];
      for (const dir of searchDirs) {
        candidates.push(path.join(dir, "switch_titles_artwork.json"));
        candidates.push(
          path.join(dir, "artwork", "switch_titles_artwork.json")
        );
        candidates.push(path.join(dir, "covers", "switch_titles_artwork.json"));
      }

      for (const filePath of candidates) {
        if (!fs.existsSync(filePath)) continue;
        try {
          const raw = JSON.parse(
            await fsp.readFile(filePath, "utf8")
          ) as Record<string, Record<string, unknown>>;
          for (const [tidRaw, item] of Object.entries(raw)) {
            if (!item || typeof item !== "object") continue;
            const titleId = tidRaw.trim().toUpperCase();
            const urls = extractArtworkUrls(item);
            if (!urls.icon && !urls.banner) continue;
            const name =
              typeof item.name === "string" ? item.name.trim() : titleId;
            const foldedName = normalizeSwitchTitle(name);
            const parsed: ParsedArtworkEntry = {
              titleId,
              name,
              foldedName,
              iconUrl: urls.icon,
              bannerUrl: urls.banner,
            };
            byTid.set(titleId, parsed);
            if (foldedName && !byFoldedName.has(foldedName)) {
              byFoldedName.set(foldedName, parsed);
            }
            entries.push(parsed);
          }
          AppLogHub.info(
            "nxnative",
            `Loaded ${entries.length} Switch artwork entries from ${filePath}`
          );
          break;
        } catch (err) {
          AppLogHub.warn(
            "nxnative",
            `Failed reading ${filePath}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }

      return { byTid, byFoldedName, entries };
    })();
    return this.dbPromise;
  }

  protected static async loadNormTitleIndex(): Promise<Map<string, string>> {
    if (this.normIndexPromise) return this.normIndexPromise;
    this.normIndexPromise = (async () => {
      const map = new Map<string, string>();
      const dirs = await NxPathsService.getArtworkSearchDirectories();
      for (const dir of dirs) {
        const candidate = path.join(dir, "titles_norm_index_v1.tsv");
        if (!fs.existsSync(candidate)) continue;
        try {
          const text = await fsp.readFile(candidate, "utf8");
          for (const line of text.split(/\r?\n/)) {
            if (!line) continue;
            const tab = line.indexOf("\t");
            if (tab <= 0) continue;
            const tid = line.slice(0, tab).trim().toUpperCase();
            const norm = normalizeSwitchTitle(line.slice(tab + 1));
            if (tid && norm && !map.has(norm)) {
              map.set(norm, tid);
            }
          }
          break;
        } catch {
          // Ignore malformed TSV index
        }
      }
      return map;
    })();
    return this.normIndexPromise;
  }

  protected static async getOnlineCachePath(): Promise<string> {
    const appSupport = await NxPathsService.getAppSupportDirectory();
    return path.join(appSupport, "artwork", "online_artwork_cache.json");
  }

  protected static async loadOnlineCache(): Promise<
    Record<string, OnlineArtworkCacheRecord>
  > {
    if (this.onlineCache) return this.onlineCache;
    try {
      const cachePath = await this.getOnlineCachePath();
      if (fs.existsSync(cachePath)) {
        const parsed = JSON.parse(await fsp.readFile(cachePath, "utf8"));
        if (parsed && typeof parsed === "object") {
          this.onlineCache = parsed as Record<string, OnlineArtworkCacheRecord>;
          return this.onlineCache;
        }
      }
    } catch {
      // Ignore corrupt cache file
    }
    this.onlineCache = {};
    return this.onlineCache;
  }

  protected static async saveOnlineCache(): Promise<void> {
    if (!this.onlineCache) return;
    try {
      const cachePath = await this.getOnlineCachePath();
      await fsp.mkdir(path.dirname(cachePath), { recursive: true });
      await fsp.writeFile(cachePath, JSON.stringify(this.onlineCache, null, 2));
    } catch {
      // Non-fatal
    }
  }

  protected static async findLocalCachedAsset(
    keys: string[],
    suffixes: string[],
    subdirs: string[] = ["covers", "artwork", "banners", ""]
  ): Promise<string | null> {
    const dirs = await NxPathsService.getArtworkSearchDirectories();

    for (const key of keys) {
      if (!key) continue;
      const variants = Array.from(
        new Set([key, key.toUpperCase(), key.toLowerCase()])
      );
      for (const dir of dirs) {
        for (const sub of subdirs) {
          const baseDir = sub ? path.join(dir, sub) : dir;
          if (!fs.existsSync(baseDir)) continue;
          for (const variant of variants) {
            for (const suffix of suffixes) {
              for (const ext of IMAGE_EXTS) {
                const candidate = path.join(
                  baseDir,
                  `${variant}${suffix}${ext}`
                );
                if (this.isUsableFile(candidate)) {
                  return candidate;
                }
              }
            }
          }
        }
      }
    }
    return null;
  }

  protected static findBundleResourceAsset(
    appPath: string | null | undefined,
    kind: "cover" | "hero"
  ): string | null {
    if (!appPath) return null;
    const resourcesDir = path.join(appPath, "Contents", "Resources");
    if (!fs.existsSync(resourcesDir)) return null;
    const stems =
      kind === "hero"
        ? ["banner", "hero", "splash", "background"]
        : ["cover", "artwork", "icon"];
    for (const stem of stems) {
      for (const ext of IMAGE_EXTS) {
        const candidate = path.join(resourcesDir, `${stem}${ext}`);
        if (this.isUsableFile(candidate)) {
          return candidate;
        }
      }
    }
    return null;
  }
}
