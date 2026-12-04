import { parseSpotifyPlaylistUrl } from "./spotify-source.js";
import { parseSoundCloudUrl } from "./soundcloud-source.js";
import { parseAppleMusicPlaylistUrl } from "./apple-source.js";
import type { MusicEntityKind } from "../../../../types/ipc/music.ipc.types";

export interface ParsedSourceTrack {
  title: string;
  artist: string;
  artists?: string[];
  album?: string;
  durationSec?: number;
  sourceId?: string;
  isrc?: string;
  artworkUrl?: string;
}

export interface ParsedSourcePlaylist {
  sourcePlatform: "spotify" | "deezer" | "apple" | "soundcloud" | "csv" | "m3u";
  entityKind?: MusicEntityKind;
  title: string;
  artistName?: string;
  artworkUrl: string;
  tracks: ParsedSourceTrack[];
  sourceKey?: string;
  sourceTotal?: number;
  sourceComplete?: boolean;
  sourceWarning?: string;
}

export function detectPlaylistPlatform(
  url: string
): "spotify" | "deezer" | "apple" | "soundcloud" | null {
  const lower = url.trim().toLowerCase();
  if (lower.includes("open.spotify.com/playlist/")) return "spotify";
  if (lower.includes("deezer.com/") && lower.includes("/playlist/"))
    return "deezer";
  if (
    lower.includes("music.apple.com/") &&
    (lower.includes("/playlist/") ||
      lower.includes("/album/") ||
      lower.includes("/song/") ||
      lower.includes("/artist/"))
  ) {
    return "apple";
  }
  if (lower.includes("soundcloud.com/")) return "soundcloud";
  return null;
}

export function parseCsvPlaylist(
  fileName: string,
  content: string
): ParsedSourcePlaylist {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const tracks: ParsedSourceTrack[] = [];
  if (lines.length === 0) {
    return {
      sourcePlatform: "csv",
      title: fileName.replace(/\.csv$/i, "") || "Playlist Importada",
      artworkUrl: "",
      tracks,
    };
  }

  const header = lines[0].toLowerCase();
  const hasHeader =
    header.includes("track") ||
    header.includes("title") ||
    header.includes("artist");
  const startIdx = hasHeader ? 1 : 0;

  for (let i = startIdx; i < lines.length; i++) {
    const cols = lines[i]
      .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
      .map((c) => c.replace(/^"|"$/g, "").trim());
    if (cols.length >= 2) {
      const title = cols[0];
      const artist = cols[1];
      if (title) tracks.push({ title, artist: artist || "" });
    }
  }

  return {
    sourcePlatform: "csv",
    title: fileName.replace(/\.csv$/i, "") || "Playlist Importada",
    artworkUrl: "",
    tracks,
  };
}

export function parseM3uPlaylist(
  fileName: string,
  content: string
): ParsedSourcePlaylist {
  const lines = content.split(/\r?\n/).map((l) => l.trim());
  const tracks: ParsedSourceTrack[] = [];
  for (const line of lines) {
    if (!line.startsWith("#EXTINF:")) continue;
    const commaIdx = line.indexOf(",");
    if (commaIdx < 0) continue;
    const label = line.slice(commaIdx + 1).trim();
    const parts = label.split(" - ");
    if (parts.length >= 2) {
      tracks.push({
        artist: parts[0].trim(),
        title: parts.slice(1).join(" - ").trim(),
      });
    } else if (label) {
      tracks.push({ title: label, artist: "" });
    }
  }
  return {
    sourcePlatform: "m3u",
    title: fileName.replace(/\.m3u8?$/i, "") || "Playlist Importada",
    artworkUrl: "",
    tracks,
  };
}

async function parseDeezerPlaylistUrl(
  url: string
): Promise<ParsedSourcePlaylist> {
  const match = url.match(/playlist\/(\d+)/i);
  if (!match) throw new Error("URL de playlist do Deezer inválida.");
  const res = await fetch(`https://api.deezer.com/playlist/${match[1]}`);
  if (!res.ok)
    throw new Error("Não foi possível carregar a playlist do Deezer.");
  const data = (await res.json()) as {
    title?: string;
    picture_medium?: string;
    tracks?: { data?: Array<{ title?: string; artist?: { name?: string } }> };
  };
  const tracks = (data.tracks?.data ?? [])
    .filter((t) => t.title)
    .map((t) => ({
      title: t.title || "",
      artist: t.artist?.name || "",
    }));
  return {
    sourcePlatform: "deezer",
    title: data.title || "Playlist Deezer",
    artworkUrl: data.picture_medium || "",
    tracks,
  };
}

export async function parsePlaylistFromUrl(
  url: string
): Promise<ParsedSourcePlaylist> {
  const platform = detectPlaylistPlatform(url);
  const readers = {
    deezer: parseDeezerPlaylistUrl,
    spotify: parseSpotifyPlaylistUrl,
    apple: parseAppleMusicPlaylistUrl,
    soundcloud: parseSoundCloudUrl,
  };
  if (!platform)
    throw new Error(
      "Link não suportado. Cole uma URL pública do Spotify, Apple Music, SoundCloud ou Deezer."
    );
  const result = await readers[platform](url);
  const canonical = new URL(url);
  canonical.hash = "";
  for (const key of [...canonical.searchParams.keys()])
    if (key !== "i") canonical.searchParams.delete(key);
  result.sourceKey = canonical.toString();
  return result;
}
