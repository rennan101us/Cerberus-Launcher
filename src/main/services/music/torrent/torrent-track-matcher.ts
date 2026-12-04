import path from "node:path";
import type { MusicTrackStreamInfo } from "../../../../types/ipc/music.ipc.types.js";

export interface TorrentFileDescriptor {
  index: number;
  name: string;
  path: string;
  length: number;
}

const AUDIO_MIME_BY_EXT: Record<
  string,
  { mime: string; format: MusicTrackStreamInfo["format"] }
> = {
  ".flac": { mime: "audio/flac", format: "FLAC" },
  ".mp3": { mime: "audio/mpeg", format: "MP3" },
  ".m4a": { mime: "audio/mp4", format: "M4A" },
  ".aac": { mime: "audio/aac", format: "M4A" },
  ".ogg": { mime: "audio/ogg", format: "OGG" },
  ".opus": { mime: "audio/opus", format: "OPUS" },
  ".wav": { mime: "audio/wav", format: "WAV" },
  ".webm": { mime: "audio/webm", format: "OPUS" },
};

export function getAudioMimeInfo(fileName: string): {
  mime: string;
  format: MusicTrackStreamInfo["format"];
} | null {
  const ext = path.extname(fileName).toLowerCase();
  return AUDIO_MIME_BY_EXT[ext] ?? null;
}

export function isSupportedAudioFile(fileName: string): boolean {
  return getAudioMimeInfo(fileName) !== null;
}

function normalizeAudioTitle(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/^\s*(?:cd\s*\d+\s*[-_.]?\s*)?\d{1,3}\s*[-_.)\s]+/i, "")
    .replace(
      /\[[^\]]*\]|\([^)]*(?:flac|320|mp3|remaster|official|audio|video|explicit|bonus|version|feat\.?[^)]*)\)/gi,
      " "
    )
    .replace(/\b(feat|ft|featuring)\.?\s+.+$/i, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  return text.split(" ").filter((t) => t.length >= 2);
}

function scoreFileMatch(
  file: TorrentFileDescriptor,
  trackTitle: string,
  artistName: string,
  albumName?: string
): number {
  const normTarget = normalizeAudioTitle(trackTitle);
  const normFile = normalizeAudioTitle(file.name);
  if (!normTarget || !normFile) return 0;

  let score = 0;
  if (normFile === normTarget) {
    score += 120;
  } else if (normFile.includes(normTarget) || normTarget.includes(normFile)) {
    const ratio =
      Math.min(normFile.length, normTarget.length) /
      Math.max(normFile.length, normTarget.length);
    score += Math.round(70 + ratio * 35);
  } else {
    const targetTokens = tokenize(normTarget);
    const fileTokens = new Set(tokenize(normFile));
    if (targetTokens.length === 0) return 0;
    let hits = 0;
    for (const tok of targetTokens) {
      if (fileTokens.has(tok)) hits += 1;
    }
    const overlap = hits / targetTokens.length;
    if (overlap < 0.5) return 0;
    score += Math.round(overlap * 80);
  }

  // Boost if path matches album or artist (useful in discography torrents)
  const fullPathNorm = normalizeAudioTitle(file.path.replace(/[\\/]/g, " "));
  if (albumName) {
    const albumTokens = tokenize(normalizeAudioTitle(albumName));
    const albumHits = albumTokens.filter((t) =>
      fullPathNorm.includes(t)
    ).length;
    if (albumTokens.length > 0 && albumHits / albumTokens.length >= 0.6) {
      score += 18;
    }
  }
  const artistTokens = tokenize(normalizeAudioTitle(artistName));
  if (
    artistTokens.length > 0 &&
    artistTokens.every((t) => fullPathNorm.includes(t))
  ) {
    score += 10;
  }

  // Slightly prefer FLAC over MP3 if identical track appears twice
  const mimeInfo = getAudioMimeInfo(file.name);
  if (mimeInfo?.format === "FLAC") score += 6;

  // Penalize tiny files (< 150 KB, usually samples or corrupted)
  if (file.length > 0 && file.length < 150 * 1024) score -= 50;

  return score;
}

/**
 * Selects the best matching audio file inside a torrent (album, single, or discography).
 */
export function matchTrackInTorrentFiles(
  files: TorrentFileDescriptor[],
  trackTitle: string,
  artistName: string,
  albumName?: string
): TorrentFileDescriptor | null {
  const audioFiles = files.filter((f) => isSupportedAudioFile(f.name));
  if (audioFiles.length === 0) return null;

  // If the torrent contains a single audio file, use it if it's reasonably sized
  if (audioFiles.length === 1) {
    const only = audioFiles[0];
    return only.length === 0 || only.length >= 150 * 1024 ? only : null;
  }

  let best: TorrentFileDescriptor | null = null;
  let bestScore = 0;
  for (const file of audioFiles) {
    const s = scoreFileMatch(file, trackTitle, artistName, albumName);
    if (s > bestScore) {
      bestScore = s;
      best = file;
    }
  }

  return bestScore >= 55 ? best : null;
}
