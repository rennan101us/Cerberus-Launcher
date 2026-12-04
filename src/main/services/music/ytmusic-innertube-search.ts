import type { MusicTrack } from "../../../types/ipc/music.ipc.types";

const YTMUSIC_SEARCH_URL =
  "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";

const FILTER_PARAMS: Record<"songs" | "videos", string> = {
  songs: "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D",
  videos: "EgWKAQIQAWoKEAkQBRAKEAMQBA%3D%3D",
};

interface TextRun {
  text?: string;
}

interface FlexColumn {
  musicResponsiveListItemFlexColumnRenderer?: {
    text?: { runs?: TextRun[] };
  };
}

interface ResponsiveItem {
  musicResponsiveListItemRenderer?: {
    playlistItemData?: { videoId?: string };
    overlay?: {
      musicItemThumbnailOverlayRenderer?: {
        content?: {
          musicPlayButtonRenderer?: {
            playNavigationEndpoint?: {
              watchEndpoint?: { videoId?: string };
            };
          };
        };
      };
    };
    thumbnail?: {
      musicThumbnailRenderer?: {
        thumbnail?: { thumbnails?: Array<{ url?: string }> };
      };
    };
    flexColumns?: FlexColumn[];
  };
}

function parseDurationText(raw: string): number {
  const parts = raw
    .trim()
    .split(":")
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function upgradeThumb(url: string, videoId: string): string {
  if (!url) return `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`;
  if (url.includes("googleusercontent.com")) {
    return url.replace(/=w\d+-h\d+[^&\s]*/i, "=w544-h544-l90-rj");
  }
  return url;
}

function collectRenderers(node: unknown, out: ResponsiveItem[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectRenderers(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.musicResponsiveListItemRenderer) {
    out.push(obj as ResponsiveItem);
    return;
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === "object") collectRenderers(val, out);
  }
}

export function parseInnerTubeSearchResponse(
  payload: unknown,
  limit = 12
): MusicTrack[] {
  const items: ResponsiveItem[] = [];
  collectRenderers(payload, items);

  const seen = new Set<string>();
  const tracks: MusicTrack[] = [];

  for (const entry of items) {
    const r = entry.musicResponsiveListItemRenderer;
    if (!r) continue;
    const videoId =
      r.playlistItemData?.videoId ||
      r.overlay?.musicItemThumbnailOverlayRenderer?.content
        ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
        ?.videoId;
    if (!videoId || seen.has(videoId)) continue;

    const cols = r.flexColumns ?? [];
    const titleRuns =
      cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
    const title = titleRuns
      .map((run) => run.text ?? "")
      .join("")
      .trim();
    if (!title) continue;

    const metaRuns =
      cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
    const metaParts = metaRuns
      .map((run) => (run.text ?? "").trim())
      .filter((part) => part && part !== "•" && part !== "·");

    let durationSec = 0;
    const nonDuration: string[] = [];
    for (const part of metaParts) {
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(part)) {
        durationSec = parseDurationText(part);
      } else if (!/^(song|video|música|vídeo|single|ep|\d+.*views?)$/i.test(part)) {
        nonDuration.push(part);
      }
    }

    const artist = nonDuration[0] || "Unknown Artist";
    const album = nonDuration.length > 1 ? nonDuration[1] : undefined;
    const thumbs =
      r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [];
    const rawThumb = thumbs[thumbs.length - 1]?.url || "";

    seen.add(videoId);
    tracks.push({
      id: videoId,
      title,
      artist,
      album,
      durationSec,
      artworkUrl: upgradeThumb(rawThumb, videoId),
      source: "ytmusic",
    });

    if (tracks.length >= limit) break;
  }

  return tracks;
}

export async function searchYtMusicInnerTube(
  query: string,
  filter: "songs" | "videos" = "songs",
  limit = 12
): Promise<MusicTrack[]> {
  const clean = query.trim();
  if (!clean) return [];

  const body = {
    context: {
      client: {
        clientName: "WEB_REMIX",
        clientVersion: "1.20241120.01.00",
        hl: "en",
        gl: "US",
      },
    },
    query: clean,
    params: FILTER_PARAMS[filter],
  };

  const res = await fetch(YTMUSIC_SEARCH_URL, {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Content-Type": "application/json",
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Origin: "https://music.youtube.com",
      Referer: "https://music.youtube.com/",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`InnerTube search HTTP ${res.status}`);
  }

  const json = await res.json();
  return parseInnerTubeSearchResponse(json, limit);
}
