export type AudioFormatHint =
  | "FLAC"
  | "MP3"
  | "M4A"
  | "OGG"
  | "OPUS"
  | "WAV"
  | "UNKNOWN";

export interface TrackSearchQuery {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
}

export interface AudioTorrentCandidate {
  title: string;
  magnetUri: string;
  infoHash: string;
  seeders: number;
  leechers: number;
  sizeBytes: number;
  formatHint: AudioFormatHint;
  bitrateKbps?: number;
  indexerId: string;
}

export interface AudioIndexerAdapter {
  id: string;
  label: string;
  tier: "general" | "specialized";
  genres?: string[];
  search: (
    query: string,
    fetcher?: typeof fetch
  ) => Promise<AudioTorrentCandidate[]>;
}

export const PUBLIC_AUDIO_TRACKERS = [
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://open.stealth.si:80/announce",
  "udp://tracker.torrent.eu.org:451/announce",
  "udp://exodus.desync.com:6969/announce",
  "udp://tracker.tiny-vps.com:6969/announce",
  "udp://open.demonii.com:1337/announce",
  "wss://tracker.openwebtorrent.com",
];

const BLOCKED_SOFTWARE_RE =
  /\b(crack|keygen|repack|fitgirl|dodi|codex|skidrow|plaza|elamigos|setup\.exe|\.msi|\.apk|\.iso|windows\s*1[01]|x64\s*patch|vst3?\s*plugin|daw\s*crack|fl\s*studio|ableton\s*live)\b/i;

export function isSuspiciousNonAudioRelease(title: string): boolean {
  return BLOCKED_SOFTWARE_RE.test(title);
}

export function detectAudioFormatHint(title: string): {
  formatHint: AudioFormatHint;
  bitrateKbps?: number;
} {
  const lower = title.toLowerCase();
  if (/\b(flac|24bit|24-bit|lossless|hi-res)\b/.test(lower)) {
    return { formatHint: "FLAC", bitrateKbps: 1000 };
  }
  if (/\b(320\s*k?bps?|320k|cbr\s*320|mp3\s*320)\b/.test(lower)) {
    return { formatHint: "MP3", bitrateKbps: 320 };
  }
  if (/\b(v0|v2|mp3)\b/.test(lower)) {
    return { formatHint: "MP3", bitrateKbps: lower.includes("v0") ? 245 : 192 };
  }
  if (/\b(m4a|aac|alac)\b/.test(lower)) {
    return { formatHint: "M4A", bitrateKbps: 256 };
  }
  if (/\b(opus)\b/.test(lower)) {
    return { formatHint: "OPUS", bitrateKbps: 160 };
  }
  if (/\b(ogg|vorbis)\b/.test(lower)) {
    return { formatHint: "OGG", bitrateKbps: 192 };
  }
  if (/\b(wav|pcm)\b/.test(lower)) {
    return { formatHint: "WAV", bitrateKbps: 1411 };
  }
  return { formatHint: "UNKNOWN" };
}

export function extractInfoHash(magnetOrHash: string): string {
  const direct = magnetOrHash.trim();
  if (/^[a-f0-9]{40}$/i.test(direct)) return direct.toLowerCase();
  const match = /xt=urn:btih:([a-f0-9]{40}|[a-z2-7]{32})/i.exec(direct);
  return match ? match[1].toLowerCase() : "";
}

export function buildMagnetUri(infoHash: string, title: string): string {
  const cleanHash = infoHash.trim().toLowerCase();
  const params = new URLSearchParams();
  params.set("dn", title);
  for (const tr of PUBLIC_AUDIO_TRACKERS) {
    params.append("tr", tr);
  }
  return `magnet:?xt=urn:btih:${cleanHash}&${params.toString()}`;
}

export function parseHumanSizeToBytes(raw: string): number {
  const m = /([\d.,]+)\s*(b|kb|kib|mb|mib|gb|gib|tb|tib)/i.exec(raw);
  if (!m) return 0;
  const value = Number.parseFloat(m[1].replace(",", "."));
  if (!Number.isFinite(value)) return 0;
  const unit = m[2].toLowerCase();
  const mult: Record<string, number> = {
    b: 1,
    kb: 1024,
    kib: 1024,
    mb: 1024 ** 2,
    mib: 1024 ** 2,
    gb: 1024 ** 3,
    gib: 1024 ** 3,
    tb: 1024 ** 4,
    tib: 1024 ** 4,
  };
  return Math.round(value * (mult[unit] ?? 1));
}
