import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { getAudioMimeInfo } from "./torrent-track-matcher.js";

export interface StreamableTorrentFile {
  name: string;
  length: number;
  createReadStream: (opts?: {
    start?: number;
    end?: number;
  }) => NodeJS.ReadableStream;
}

export interface StreamServerContext {
  getCacheDir: () => string;
  getTorrentFile: (
    infoHash: string,
    fileIndex: number
  ) => StreamableTorrentFile | null;
}

export class TorrentHttpRangeServer {
  private server: http.Server | null = null;
  private port = 0;

  constructor(private readonly ctx: StreamServerContext) {}

  public async ensureStarted(): Promise<number> {
    if (this.server && this.port > 0) return this.port;

    this.server = http.createServer((req, res) => {
      this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(0, "127.0.0.1", () => {
        const addr = this.server!.address();
        if (addr && typeof addr === "object") {
          this.port = addr.port;
        }
        resolve();
      });
    });

    return this.port;
  }

  public close(): void {
    if (this.server) {
      try {
        this.server.close();
      } catch {
        // ignore
      }
      this.server = null;
      this.port = 0;
    }
  }

  private handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): void {
    const url = new URL(req.url || "/", "http://127.0.0.1");

    if (url.pathname === "/cached") {
      const targetPath = url.searchParams.get("path") || "";
      const cacheRoot = path.resolve(this.ctx.getCacheDir());
      const resolved = path.resolve(targetPath);
      if (!resolved.startsWith(cacheRoot) || !fs.existsSync(resolved)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const stat = fs.statSync(resolved);
      const mime = getAudioMimeInfo(resolved)?.mime || "audio/mpeg";
      this.serveRange(req, res, stat.size, mime, (start, end) =>
        fs.createReadStream(resolved, { start, end })
      );
      return;
    }

    const match = /^\/stream\/([a-f0-9]+)\/(\d+)$/i.exec(url.pathname);
    if (!match) {
      res.writeHead(404);
      res.end();
      return;
    }

    const file = this.ctx.getTorrentFile(match[1], Number(match[2]));
    if (!file) {
      res.writeHead(404);
      res.end();
      return;
    }

    const mime = getAudioMimeInfo(file.name)?.mime || "audio/mpeg";
    this.serveRange(req, res, file.length, mime, (start, end) =>
      file.createReadStream({ start, end })
    );
  }

  private serveRange(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    totalLength: number,
    mimeType: string,
    createStream: (start: number, end: number) => NodeJS.ReadableStream
  ): void {
    const range = req.headers.range;
    let start = 0;
    let end = Math.max(0, totalLength - 1);
    let status = 200;

    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      if (m) {
        if (m[1]) start = Math.min(totalLength - 1, Number(m[1]));
        if (m[2]) end = Math.min(totalLength - 1, Number(m[2]));
        if (end < start) end = Math.max(start, totalLength - 1);
        status = 206;
      }
    }

    const chunkSize = Math.max(0, end - start + 1);
    const headers: Record<string, string | number> = {
      "Content-Type": mimeType,
      "Accept-Ranges": "bytes",
      "Content-Length": chunkSize,
      "Cache-Control": "no-store",
    };
    if (status === 206) {
      headers["Content-Range"] = `bytes ${start}-${end}/${totalLength}`;
    }

    res.writeHead(status, headers);
    const stream = createStream(start, end);
    stream.on("error", () => {
      if (!res.writableEnded) res.end();
    });
    req.on("close", () => {
      const destroyable = stream as unknown as { destroy?: () => void };
      destroyable.destroy?.();
    });
    stream.pipe(res);
  }
}
