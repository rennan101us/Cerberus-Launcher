import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import type {
  MusicStreamCacheStats,
  MusicTrack,
  MusicTrackStreamInfo,
} from "../../../../types/ipc/music.ipc.types.js";
import type { AudioTorrentCandidate } from "./audio-torrent-types.js";
import { TorrentCacheManager } from "./torrent-cache-manager.js";
import { TorrentHttpRangeServer } from "./torrent-http-server.js";
import {
  getAudioMimeInfo,
  matchTrackInTorrentFiles,
  type TorrentFileDescriptor,
} from "./torrent-track-matcher.js";

interface WtFile {
  name: string;
  path: string;
  length: number;
  select: (priority?: number) => void;
  deselect: () => void;
  createReadStream: (opts?: {
    start?: number;
    end?: number;
  }) => NodeJS.ReadableStream;
}

interface WtTorrent {
  infoHash: string;
  files: WtFile[];
  pieces: unknown[];
  numPeers: number;
  deselect: (start: number, end: number, priority?: number | boolean) => void;
  destroy: (opts?: { destroyStore?: boolean }, cb?: () => void) => void;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
}

interface WtClient {
  add: (
    magnetUri: string,
    opts: { path: string; destroyStoreOnDestroy?: boolean },
    cb: (torrent: WtTorrent) => void
  ) => WtTorrent;
  destroy: (cb?: () => void) => void;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
}

export interface OpenedTorrentStream {
  streamUrl: string;
  mimeType: string;
  streamInfo: MusicTrackStreamInfo;
  badge: string;
}

const METADATA_TIMEOUT_MS = 10_000;

class MusicTorrentStreamer {
  private client: WtClient | null = null;
  private activeTorrent: WtTorrent | null = null;
  private activeCandidate: AudioTorrentCandidate | null = null;
  private activeFilePath: string | null = null;
  private cacheManager: TorrentCacheManager | null = null;
  private readonly httpServer: TorrentHttpRangeServer;

  constructor() {
    this.httpServer = new TorrentHttpRangeServer({
      getCacheDir: () => this.getCacheManager().getCacheDir(),
      getTorrentFile: (hash, fileIndex) => {
        if (
          !this.activeTorrent ||
          this.activeTorrent.infoHash.toLowerCase() !== hash.toLowerCase()
        ) {
          return null;
        }
        return this.activeTorrent.files[fileIndex] ?? null;
      },
    });
    app.on("before-quit", () => this.dispose());
  }

  public getCacheManager(): TorrentCacheManager {
    if (!this.cacheManager) {
      const dir = path.join(app.getPath("userData"), "music-torrent-cache");
      this.cacheManager = new TorrentCacheManager(dir, 2048);
    }
    return this.cacheManager;
  }

  public setCacheLimitMb(limitMb: number): void {
    this.getCacheManager().setLimitMb(limitMb);
  }

  public getCacheStats(): MusicStreamCacheStats {
    return this.getCacheManager().getStats();
  }

  public clearCache(): { clearedBytes: number } {
    const clearedBytes = this.getCacheManager().clearCache(
      this.activeFilePath ?? undefined
    );
    return { clearedBytes };
  }

  private async ensureClient(): Promise<WtClient> {
    if (this.client) return this.client;
    const mod = (await import("webtorrent")) as unknown as {
      default?: new (opts?: Record<string, unknown>) => WtClient;
    };
    const WebTorrentCtor =
      mod.default ??
      (mod as unknown as new (opts?: Record<string, unknown>) => WtClient);
    this.client = new WebTorrentCtor({ dht: true, lsd: false, webSeeds: true });
    this.client.on("error", () => {});
    return this.client;
  }

  public async tryCachedTrack(
    track: MusicTrack
  ): Promise<OpenedTorrentStream | null> {
    const key = TorrentCacheManager.buildTrackKey(
      track.artist,
      track.title,
      track.album
    );
    const entry = this.getCacheManager().getCachedTrack(key);
    if (!entry) return null;
    const port = await this.httpServer.ensureStarted();
    this.activeFilePath = entry.filePath;
    const fmt = (entry.format as MusicTrackStreamInfo["format"]) || "FLAC";
    return {
      streamUrl: `http://127.0.0.1:${port}/cached?path=${encodeURIComponent(entry.filePath)}`,
      mimeType: entry.mimeType,
      streamInfo: { provider: "cache", format: fmt, fromCache: true },
      badge: `${fmt} · Cache Local`,
    };
  }

  public async tryActiveAlbumTorrent(
    track: MusicTrack
  ): Promise<OpenedTorrentStream | null> {
    if (!this.activeTorrent) return null;
    return this.selectTrackFromTorrent(
      this.activeTorrent,
      track,
      this.activeCandidate
    );
  }

  public async openCandidateStream(
    candidate: AudioTorrentCandidate,
    track: MusicTrack
  ): Promise<OpenedTorrentStream | null> {
    if (
      this.activeTorrent &&
      this.activeTorrent.infoHash.toLowerCase() ===
        candidate.infoHash.toLowerCase()
    ) {
      return this.selectTrackFromTorrent(this.activeTorrent, track, candidate);
    }

    this.stopActiveSwarm();
    const client = await this.ensureClient();
    const cacheDir = this.getCacheManager().getCacheDir();

    const torrent = await new Promise<WtTorrent | null>((resolve) => {
      let settled = false;
      const done = (t: WtTorrent | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(t);
      };
      const timer = setTimeout(() => done(null), METADATA_TIMEOUT_MS);

      try {
        const added = client.add(
          candidate.magnetUri,
          { path: cacheDir, destroyStoreOnDestroy: false },
          (readyTorrent) => done(readyTorrent)
        );
        added.on("error", () => done(null));
      } catch {
        done(null);
      }
    });

    if (!torrent) return null;

    this.activeTorrent = torrent;
    this.activeCandidate = candidate;
    const opened = await this.selectTrackFromTorrent(torrent, track, candidate);
    if (!opened) {
      this.stopActiveSwarm();
      return null;
    }
    return opened;
  }

  private async selectTrackFromTorrent(
    torrent: WtTorrent,
    track: MusicTrack,
    candidate: AudioTorrentCandidate | null
  ): Promise<OpenedTorrentStream | null> {
    const descriptors: TorrentFileDescriptor[] = torrent.files.map(
      (f, index) => ({
        index,
        name: f.name,
        path: f.path,
        length: f.length,
      })
    );
    const matched = matchTrackInTorrentFiles(
      descriptors,
      track.title,
      track.artist,
      track.album
    );
    if (!matched) return null;

    try {
      if (torrent.pieces.length > 0) {
        torrent.deselect(0, torrent.pieces.length - 1, false);
      }
      for (const f of torrent.files) f.deselect();
      torrent.files[matched.index].select(1);
    } catch {
      // ignore priority errors
    }

    const mimeInfo = getAudioMimeInfo(matched.name) ?? {
      mime: "audio/mpeg",
      format: "MP3" as const,
    };
    const port = await this.httpServer.ensureStarted();
    const diskPath = path.join(
      this.getCacheManager().getCacheDir(),
      matched.path
    );
    this.activeFilePath = diskPath;

    const trackKey = TorrentCacheManager.buildTrackKey(
      track.artist,
      track.title,
      track.album
    );
    setTimeout(() => {
      if (fs.existsSync(diskPath)) {
        this.getCacheManager().registerCachedTrack({
          key: trackKey,
          filePath: diskPath,
          format: mimeInfo.format,
          mimeType: mimeInfo.mime,
        });
      }
    }, 4000);

    const seeds = candidate?.seeders ?? Math.max(1, torrent.numPeers);
    const fmtLabel =
      mimeInfo.format === "MP3" && candidate?.bitrateKbps
        ? `MP3 ${candidate.bitrateKbps}k`
        : mimeInfo.format;

    return {
      streamUrl: `http://127.0.0.1:${port}/stream/${torrent.infoHash}/${matched.index}`,
      mimeType: mimeInfo.mime,
      streamInfo: {
        provider: candidate?.indexerId || "fmhy-torrent",
        format: mimeInfo.format,
        bitrateKbps: candidate?.bitrateKbps,
        seeders: seeds,
        infoHash: torrent.infoHash,
      },
      badge: `${fmtLabel} · Torrent (${seeds} seeds)`,
    };
  }

  public stopActiveSwarm(): void {
    if (!this.activeTorrent) return;
    const toDestroy = this.activeTorrent;
    this.activeTorrent = null;
    this.activeCandidate = null;
    try {
      toDestroy.destroy({ destroyStore: false });
    } catch {
      // ignore
    }
  }

  public dispose(): void {
    this.stopActiveSwarm();
    if (this.client) {
      try {
        this.client.destroy();
      } catch {
        // ignore
      }
      this.client = null;
    }
    this.httpServer.close();
  }
}

export const musicTorrentStreamer = new MusicTorrentStreamer();
