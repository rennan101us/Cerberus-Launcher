import fs from "node:fs";
import path from "node:path";
import type { MusicStreamCacheStats } from "../../../../types/ipc/music.ipc.types.js";

const INDEX_FILE = ".cache-index.json";
const DEFAULT_LIMIT_MB = 2048;

export interface CachedTrackEntry {
  key: string;
  filePath: string;
  format: string;
  mimeType: string;
  sizeBytes: number;
  lastAccessAt: number;
}

interface CacheIndexSchema {
  entries: Record<string, CachedTrackEntry>;
}

export class TorrentCacheManager {
  private readonly cacheDir: string;
  private limitBytes: number;

  constructor(cacheDir: string, limitMb = DEFAULT_LIMIT_MB) {
    this.cacheDir = cacheDir;
    this.limitBytes = Math.max(256, limitMb) * 1024 * 1024;
  }

  public getCacheDir(): string {
    fs.mkdirSync(this.cacheDir, { recursive: true });
    return this.cacheDir;
  }

  public setLimitMb(limitMb: number): void {
    this.limitBytes =
      Math.max(256, Math.min(20480, Math.round(limitMb))) * 1024 * 1024;
    void this.enforceLimit();
  }

  public getLimitBytes(): number {
    return this.limitBytes;
  }

  private getIndexPath(): string {
    return path.join(this.getCacheDir(), INDEX_FILE);
  }

  private readIndex(): CacheIndexSchema {
    try {
      const raw = fs.readFileSync(this.getIndexPath(), "utf-8");
      const parsed = JSON.parse(raw) as CacheIndexSchema;
      if (parsed && typeof parsed.entries === "object") return parsed;
    } catch {
      // ignore missing/corrupted index
    }
    return { entries: {} };
  }

  private writeIndex(index: CacheIndexSchema): void {
    try {
      fs.writeFileSync(
        this.getIndexPath(),
        JSON.stringify(index, null, 2),
        "utf-8"
      );
    } catch {
      // ignore write errors
    }
  }

  public static buildTrackKey(
    artist: string,
    title: string,
    album?: string
  ): string {
    return `${artist}|${album || ""}|${title}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9|]/g, "")
      .trim();
  }

  public getCachedTrack(key: string): CachedTrackEntry | null {
    const index = this.readIndex();
    const entry = index.entries[key];
    if (!entry) return null;
    if (!fs.existsSync(entry.filePath)) {
      delete index.entries[key];
      this.writeIndex(index);
      return null;
    }
    entry.lastAccessAt = Date.now();
    this.writeIndex(index);
    return entry;
  }

  public registerCachedTrack(
    entry: Omit<CachedTrackEntry, "lastAccessAt" | "sizeBytes">
  ): void {
    if (!fs.existsSync(entry.filePath)) return;
    const stat = fs.statSync(entry.filePath);
    const index = this.readIndex();
    index.entries[entry.key] = {
      ...entry,
      sizeBytes: stat.size,
      lastAccessAt: Date.now(),
    };
    this.writeIndex(index);
    void this.enforceLimit(entry.filePath);
  }

  private walkFiles(
    dir: string
  ): Array<{ filePath: string; size: number; mtimeMs: number }> {
    const results: Array<{ filePath: string; size: number; mtimeMs: number }> =
      [];
    if (!fs.existsSync(dir)) return results;
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (dirent.name === INDEX_FILE) continue;
      const full = path.join(dir, dirent.name);
      if (dirent.isDirectory()) {
        results.push(...this.walkFiles(full));
      } else if (dirent.isFile()) {
        try {
          const st = fs.statSync(full);
          results.push({ filePath: full, size: st.size, mtimeMs: st.mtimeMs });
        } catch {
          // ignore
        }
      }
    }
    return results;
  }

  private pruneEmptyDirs(dir: string): void {
    if (!fs.existsSync(dir)) return;
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!dirent.isDirectory()) continue;
      const full = path.join(dir, dirent.name);
      this.pruneEmptyDirs(full);
      try {
        if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
      } catch {
        // ignore
      }
    }
  }

  public getStats(): MusicStreamCacheStats {
    const files = this.walkFiles(this.getCacheDir());
    const usedBytes = files.reduce((sum, f) => sum + f.size, 0);
    return {
      usedBytes,
      limitBytes: this.limitBytes,
      fileCount: files.length,
    };
  }

  public enforceLimit(protectedFilePath?: string): number {
    const files = this.walkFiles(this.getCacheDir());
    let total = files.reduce((sum, f) => sum + f.size, 0);
    if (total <= this.limitBytes) return 0;

    const index = this.readIndex();
    const accessByPath = new Map<string, number>();
    for (const e of Object.values(index.entries)) {
      accessByPath.set(e.filePath, e.lastAccessAt);
    }

    const sorted = [...files].sort((a, b) => {
      const at = accessByPath.get(a.filePath) ?? a.mtimeMs;
      const bt = accessByPath.get(b.filePath) ?? b.mtimeMs;
      return at - bt;
    });

    let freed = 0;
    for (const f of sorted) {
      if (total <= this.limitBytes) break;
      if (
        protectedFilePath &&
        path.resolve(f.filePath) === path.resolve(protectedFilePath)
      ) {
        continue;
      }
      try {
        fs.unlinkSync(f.filePath);
        total -= f.size;
        freed += f.size;
        for (const [k, v] of Object.entries(index.entries)) {
          if (v.filePath === f.filePath) delete index.entries[k];
        }
      } catch {
        // ignore
      }
    }

    this.writeIndex(index);
    this.pruneEmptyDirs(this.getCacheDir());
    return freed;
  }

  public clearCache(protectedFilePath?: string): number {
    const files = this.walkFiles(this.getCacheDir());
    let freed = 0;
    for (const f of files) {
      if (
        protectedFilePath &&
        path.resolve(f.filePath) === path.resolve(protectedFilePath)
      ) {
        continue;
      }
      try {
        fs.unlinkSync(f.filePath);
        freed += f.size;
      } catch {
        // ignore
      }
    }
    const index = this.readIndex();
    for (const [k, v] of Object.entries(index.entries)) {
      if (
        !protectedFilePath ||
        path.resolve(v.filePath) !== path.resolve(protectedFilePath)
      ) {
        delete index.entries[k];
      }
    }
    this.writeIndex(index);
    this.pruneEmptyDirs(this.getCacheDir());
    return freed;
  }
}
