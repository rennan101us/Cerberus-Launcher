import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";
import { audioStreamProxy } from "./audio-stream-proxy.js";

const execFileAsync = promisify(execFile);

export interface ResolvedAudioStream {
  url: string;
  rawUrl: string;
  mimeType: string;
  bitrate: number;
  provider: "youtubei" | "ytdlp";
  expiresAt: number;
}

const STREAM_CACHE = new Map<string, ResolvedAudioStream>();
const STREAM_TTL_MS = 3 * 60 * 60 * 1000;

const YTDLP_CANDIDATES = [
  "/opt/homebrew/bin/yt-dlp",
  "/usr/local/bin/yt-dlp",
  "/usr/bin/yt-dlp",
  "yt-dlp",
];

type InnertubeInstance = {
  getBasicInfo: (
    videoId: string,
    client?: string
  ) => Promise<{
    streaming_data?: {
      adaptive_formats?: Array<{
        has_audio?: boolean;
        has_video?: boolean;
        mime_type?: string;
        bitrate?: number;
        url?: string;
        decipher?: (player: unknown) => string;
      }>;
    };
  }>;
  session?: { player?: unknown };
};

let innertubePromise: Promise<InnertubeInstance | null> | null = null;

async function getInnertube(): Promise<InnertubeInstance | null> {
  if (innertubePromise) return innertubePromise;
  innertubePromise = (async () => {
    try {
      const mod = await import("youtubei.js");
      const Innertube = mod.Innertube ?? mod.default;
      if (!Innertube?.create) return null;
      return (await Innertube.create({
        retrieve_player: true,
        generate_session_locally: true,
      })) as unknown as InnertubeInstance;
    } catch {
      innertubePromise = null;
      return null;
    }
  })();
  return innertubePromise;
}

function findYtDlpBinary(): string | null {
  for (const candidate of YTDLP_CANDIDATES) {
    if (candidate === "yt-dlp") return candidate;
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // continue
    }
  }
  return null;
}

async function resolveViaYoutubei(
  videoId: string
): Promise<ResolvedAudioStream | null> {
  const yt = await getInnertube();
  if (!yt) return null;

  const clients: Array<string | undefined> = [
    "ANDROID_VR",
    "IOS",
    "TV_EMBEDDED",
    "ANDROID",
    "WEB",
  ];
  for (const client of clients) {
    try {
      const info = await yt.getBasicInfo(videoId, client);
      const formats = info.streaming_data?.adaptive_formats ?? [];
      const audioFormats = formats
        .filter(
          (f) =>
            (f.has_audio && !f.has_video) ||
            f.mime_type?.startsWith("audio/")
        )
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));

      // Prefer m4a/mp4 first for universal Chromium <audio> support, then webm/opus
      const preferred =
        audioFormats.find((f) => f.mime_type?.includes("audio/mp4")) ??
        audioFormats[0];
      if (!preferred) continue;

      let rawUrl: unknown = preferred.url;
      if (!rawUrl && typeof preferred.decipher === "function" && yt.session?.player) {
        rawUrl = await Promise.resolve(preferred.decipher(yt.session.player)).catch(() => null);
      }
      if (typeof rawUrl !== "string" || !rawUrl.startsWith("http")) continue;

      const mimeType = (preferred.mime_type || "audio/mp4").split(";")[0];
      const proxiedUrl = await audioStreamProxy.registerStream(rawUrl, mimeType);
      return {
        url: proxiedUrl,
        rawUrl,
        mimeType,
        bitrate: preferred.bitrate ?? 128000,
        provider: "youtubei",
        expiresAt: Date.now() + STREAM_TTL_MS,
      };
    } catch {
      // try next client
    }
  }
  return null;
}

async function resolveViaYtDlp(
  videoId: string
): Promise<ResolvedAudioStream | null> {
  const binary = findYtDlpBinary();
  if (!binary) return null;

  try {
    const { stdout } = await execFileAsync(
      binary,
      [
        "--no-playlist",
        "--no-warnings",
        "-f",
        "bestaudio[ext=m4a]/bestaudio[acodec!=none]/bestaudio",
        "-g",
        `https://www.youtube.com/watch?v=${videoId}`,
      ],
      {
        timeout: 12000,
        maxBuffer: 1024 * 1024,
      }
    );
    const rawUrl = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.startsWith("http"));
    if (!rawUrl) return null;

    const mimeType = rawUrl.includes("mime=audio%2Fwebm")
      ? "audio/webm"
      : "audio/mp4";
    const proxiedUrl = await audioStreamProxy.registerStream(rawUrl, mimeType);
    return {
      url: proxiedUrl,
      rawUrl,
      mimeType,
      bitrate: 160000,
      provider: "ytdlp",
      expiresAt: Date.now() + STREAM_TTL_MS,
    };
  } catch {
    return null;
  }
}

export async function resolveDirectAudioStream(
  videoId: string
): Promise<ResolvedAudioStream | null> {
  const cached = STREAM_CACHE.get(videoId);
  if (cached && cached.expiresAt > Date.now()) return cached;

  const stream =
    (await resolveViaYtDlp(videoId).catch(() => null)) ||
    (await resolveViaYoutubei(videoId).catch(() => null));

  if (stream) {
    STREAM_CACHE.set(videoId, stream);
  }
  return stream;
}

export function invalidateDirectAudioCache(videoId: string): void {
  STREAM_CACHE.delete(videoId);
}
