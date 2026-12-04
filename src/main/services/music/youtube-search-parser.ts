import type { MusicTrack } from "../../../types/ipc/music.ipc.types";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}
function at(value: unknown, ...keys: string[]): unknown {
  return keys.reduce<unknown>((node, key) => object(node)[key], value);
}
function text(value: unknown): string {
  const node = object(value);
  if (typeof node.content === "string") return node.content;
  if (typeof node.simpleText === "string") return node.simpleText;
  return Array.isArray(node.runs)
    ? node.runs.map((run) => object(run).text ?? "").join("")
    : "";
}

export function readYoutubeInitialData(html: string): unknown {
  const marker = /(?:var\s+)?ytInitialData\s*=\s*/g.exec(html);
  if (!marker)
    throw new Error("A página do YouTube não expôs os resultados da busca.");
  const start = marker.index + marker[0].length;
  let depth = 0,
    quoted = false,
    escaped = false;
  for (let index = start; index < html.length; index++) {
    const char = html[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{" || char === "[") depth++;
    else if (char === "}" || char === "]") {
      depth--;
      if (depth === 0) return JSON.parse(html.slice(start, index + 1));
    }
  }
  throw new Error("A resposta da busca do YouTube está incompleta.");
}

function duration(value: unknown): number {
  if (typeof value === "string" && /^\d+(?::\d{2}){1,2}$/.test(value))
    return value.split(":").reduce((sum, unit) => sum * 60 + Number(unit), 0);
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) {
      const seconds = duration(child);
      if (seconds) return seconds;
    }
  }
  return 0;
}

export function parseYoutubeTracks(data: unknown, limit = 16): MusicTrack[] {
  const result: MusicTrack[] = [];
  const seen = new Set<string>();
  const add = (id: unknown, title: string, artist: string, seconds: number) => {
    if (
      typeof id !== "string" ||
      !/^[\w-]{11}$/.test(id) ||
      !title ||
      seen.has(id)
    )
      return;
    seen.add(id);
    result.push({
      id,
      title,
      artist: artist.replace(/\s*-\s*Topic$/i, ""),
      durationSec: seconds,
      artworkUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      source: "ytmusic",
    });
  };
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object" || result.length >= limit) return;
    const node = object(value);
    const legacy = object(node.videoRenderer);
    if (legacy.videoId) {
      add(
        legacy.videoId,
        text(legacy.title),
        text(legacy.ownerText ?? legacy.shortBylineText),
        duration(text(legacy.lengthText))
      );
      return;
    }
    const current = object(node.lockupViewModel);
    if (current.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") {
      const metadata = at(current, "metadata", "lockupMetadataViewModel");
      const rows = at(
        metadata,
        "metadata",
        "contentMetadataViewModel",
        "metadataRows"
      );
      let artist = "";
      if (Array.isArray(rows))
        for (const row of rows) {
          const parts = object(row).metadataParts;
          if (!Array.isArray(parts)) continue;
          for (const part of parts) {
            const stack = text(
              at(part, "avatarStack", "avatarStackViewModel", "text")
            );
            if (stack) {
              artist = stack;
              break;
            }
          }
          if (artist) break;
        }
      if (!artist)
        artist = String(
          at(metadata, "image", "decoratedAvatarViewModel", "a11yLabel") ?? ""
        ).replace(/^Go to channel\s+/i, "");
      add(
        current.contentId,
        text(object(metadata).title),
        artist,
        duration(current.contentImage)
      );
      return;
    }
    for (const child of Object.values(node)) walk(child);
  };
  walk(data);
  return result;
}
