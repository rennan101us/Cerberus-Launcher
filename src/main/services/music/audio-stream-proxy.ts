import http from "node:http";
import crypto from "node:crypto";
import { Readable } from "node:stream";

interface ProxyStreamEntry {
  url: string;
  mimeType: string;
  userAgent: string;
  referer?: string;
  expiresAt: number;
}

const STREAM_TTL_MS = 4 * 60 * 60 * 1000;
const DEFAULT_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

class AudioStreamProxy {
  private server: http.Server | null = null;
  private port = 0;
  private startPromise: Promise<number> | null = null;
  private readonly entries = new Map<string, ProxyStreamEntry>();

  public async ensureStarted(): Promise<number> {
    if (this.server && this.port > 0) return this.port;
    if (this.startPromise) return this.startPromise;

    this.startPromise = new Promise<number>((resolve, reject) => {
      const server = http.createServer((req, res) => {
        void this.handleRequest(req, res);
      });
      server.on("error", (err) => {
        this.startPromise = null;
        reject(err);
      });
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        if (!addr || typeof addr === "string") {
          reject(new Error("Failed to bind local audio proxy"));
          return;
        }
        this.server = server;
        this.port = addr.port;
        resolve(addr.port);
      });
    });

    return this.startPromise;
  }

  public async registerStream(
    url: string,
    mimeType: string,
    options?: { userAgent?: string; referer?: string }
  ): Promise<string> {
    const port = await this.ensureStarted();
    this.pruneExpired();

    const token = crypto.randomBytes(12).toString("hex");
    this.entries.set(token, {
      url,
      mimeType: mimeType || "audio/mp4",
      userAgent: options?.userAgent || DEFAULT_UA,
      referer: options?.referer,
      expiresAt: Date.now() + STREAM_TTL_MS,
    });

    return `http://127.0.0.1:${port}/stream/${token}`;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
      }
    }
  }

  private async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const match = req.url?.match(/^\/stream\/([a-f0-9]+)/i);
    const token = match?.[1];
    const entry = token ? this.entries.get(token) : undefined;
    if (!entry || entry.expiresAt <= Date.now()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const controller = new AbortController();
    req.on("close", () => controller.abort());

    const upstreamHeaders: Record<string, string> = {
      "User-Agent": entry.userAgent,
      Accept: "*/*",
    };
    if (entry.referer) {
      upstreamHeaders.Referer = entry.referer;
    }
    if (req.headers.range) {
      upstreamHeaders.Range = String(req.headers.range);
    }

    try {
      const upstream = await fetch(entry.url, {
        method: req.method === "HEAD" ? "HEAD" : "GET",
        headers: upstreamHeaders,
        redirect: "follow",
        signal: controller.signal,
      });

      const outHeaders: Record<string, string> = {
        "Content-Type":
          upstream.headers.get("content-type") || entry.mimeType || "audio/mp4",
        "Accept-Ranges": upstream.headers.get("accept-ranges") || "bytes",
        "Cache-Control": "no-store",
      };
      const contentLength = upstream.headers.get("content-length");
      if (contentLength) outHeaders["Content-Length"] = contentLength;
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) outHeaders["Content-Range"] = contentRange;

      res.writeHead(upstream.status, outHeaders);

      if (req.method === "HEAD" || !upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(
        upstream.body as Parameters<typeof Readable.fromWeb>[0]
      );
      nodeStream.on("error", () => {
        if (!res.writableEnded) res.end();
      });
      res.on("close", () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.writeHead(502);
      }
      if (!res.writableEnded) {
        res.end();
      }
    }
  }

  public dispose(): void {
    this.entries.clear();
    if (this.server) {
      this.server.close();
      this.server = null;
      this.port = 0;
      this.startPromise = null;
    }
  }
}

export const audioStreamProxy = new AudioStreamProxy();
