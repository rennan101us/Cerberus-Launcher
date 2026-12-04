import fs from "node:fs";
import path from "node:path";
import parseTorrent, { toMagnetURI } from "parse-torrent";

export interface ParsedTorrentFileResult {
  magnetUri: string;
  infoHash: string;
  name: string;
  trackers: string[];
}

export function buildMagnetUriFallback(params: {
  infoHash: string;
  name?: string | null;
  announce?: string[];
}): string {
  const parts = [`magnet:?xt=urn:btih:${params.infoHash}`];
  if (params.name?.trim()) {
    parts.push(`dn=${encodeURIComponent(params.name.trim())}`);
  }
  const seen = new Set<string>();
  for (const tracker of params.announce ?? []) {
    const trimmed = tracker?.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    parts.push(`tr=${encodeURIComponent(trimmed)}`);
  }
  return parts.join("&");
}

export async function parseTorrentFileToMagnet(
  filePath: string
): Promise<ParsedTorrentFileResult> {
  const buffer = await fs.promises.readFile(filePath);
  const parsed = await parseTorrent(buffer);
  const infoHash = parsed?.infoHash?.trim();
  if (!infoHash) {
    throw new Error("Arquivo .torrent inválido ou sem infoHash.");
  }

  const rawName = Array.isArray(parsed.name)
    ? parsed.name[0]
    : typeof parsed.name === "string"
      ? parsed.name
      : "";
  const fallbackName = path.basename(filePath, path.extname(filePath));
  const name = (rawName || fallbackName || infoHash).trim();
  const trackers = Array.isArray(parsed.announce)
    ? parsed.announce.filter((t): t is string => typeof t === "string" && Boolean(t.trim()))
    : [];

  let magnetUri = "";
  try {
    if (typeof toMagnetURI === "function") {
      magnetUri = toMagnetURI(parsed);
    }
  } catch {
    magnetUri = "";
  }

  if (!magnetUri || !magnetUri.startsWith("magnet:")) {
    magnetUri = buildMagnetUriFallback({
      infoHash,
      name,
      announce: trackers,
    });
  }

  return {
    magnetUri,
    infoHash,
    name,
    trackers,
  };
}
