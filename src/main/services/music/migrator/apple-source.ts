import type { MusicEntityKind } from "../../../../types/ipc/music.ipc.types";
import type { ParsedSourceTrack, ParsedSourcePlaylist } from "./source-parsers";

export function readApplePlaylistItems(document: unknown): {
  tracks: ParsedSourceTrack[];
  total?: number;
} {
  const page = document as {
    data?: Array<{
      data?: {
        sections?: Array<{
          itemKind?: string;
          items?: Array<{
            title?: string;
            trackCount?: number;
            duration?: number;
            contentDescriptor?: { identifiers?: { storeAdamID?: string } };
            subtitleLinks?: Array<{ title?: string }>;
            tertiaryLinks?: Array<{ title?: string }>;
          }>;
        }>;
      };
    }>;
  };
  const sections = page?.data?.[0]?.data?.sections ?? [];
  const header = sections
    .flatMap((section) => section.items ?? [])
    .find((item) => typeof item.trackCount === "number");
  // Read the playlist's ordered rows once, rather than traversing duplicated
  // recommendations/analytics trees and deduplicating intentional occurrences.
  const rows = sections
    .filter((section) => section.itemKind === "trackLockup")
    .flatMap((section) => section.items ?? []);
  return {
    total: header?.trackCount,
    tracks: rows
      .filter((row) => row.title)
      .map((row) => ({
        title: row.title!,
        artist: (row.subtitleLinks ?? [])
          .map((link) => link.title)
          .filter(Boolean)
          .join(", "),
        album: row.tertiaryLinks?.[0]?.title,
        durationSec:
          row.duration === undefined ? undefined : row.duration / 1000,
        sourceId: row.contentDescriptor?.identifiers?.storeAdamID,
      })),
  };
}

function extractTracksFromSerializedData(
  node: unknown,
  out: ParsedSourceTrack[],
  seen: Set<string>
): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) extractTracksFromSerializedData(item, out, seen);
    return;
  }
  const obj = node as Record<string, unknown>;
  const title =
    typeof obj.title === "string"
      ? obj.title
      : typeof obj.name === "string"
        ? obj.name
        : "";
  const artistFromLinks =
    Array.isArray(obj.subtitleLinks) &&
    obj.subtitleLinks[0] &&
    typeof (obj.subtitleLinks[0] as Record<string, unknown>).title === "string"
      ? String((obj.subtitleLinks[0] as Record<string, unknown>).title)
      : "";
  const artist =
    typeof obj.artistName === "string"
      ? obj.artistName
      : artistFromLinks ||
        (typeof obj.subtitle === "string" ? obj.subtitle : "");
  const isTrackShape =
    Boolean(title) &&
    Boolean(artist) &&
    (obj.itemKind === "trackLockup" ||
      obj.contentType === "song" ||
      obj.kind === "song" ||
      typeof obj.duration === "number" ||
      typeof obj.trackNumber === "number");

  if (isTrackShape) {
    const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({
        title: title.trim(),
        artist: artist.trim(),
        album:
          typeof obj.tertiaryTitle === "string"
            ? obj.tertiaryTitle.trim()
            : undefined,
      });
    }
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === "object") {
      extractTracksFromSerializedData(val, out, seen);
    }
  }
}

export async function parseAppleMusicPlaylistUrl(
  url: string
): Promise<ParsedSourcePlaylist> {
  const parsedUrl = new URL(url);
  const path = parsedUrl.pathname.toLowerCase();
  const songQueryId = parsedUrl.searchParams.get("i");

  const entityKind: MusicEntityKind =
    songQueryId || path.includes("/song/")
      ? "song"
      : path.includes("/album/")
        ? "album"
        : path.includes("/artist/")
          ? "artist"
          : "playlist";

  // 1. Fast & reliable path via Apple iTunes Lookup API for song / album / artist
  const numericIdMatch = songQueryId
    ? [songQueryId]
    : parsedUrl.pathname.match(/\/(\d+)(?:\/)?$/);
  if (
    (entityKind !== "playlist" && numericIdMatch?.[1]) ||
    (entityKind === "song" && songQueryId)
  ) {
    const lookupId = songQueryId || numericIdMatch![1];
    const entityParam =
      entityKind === "artist" ? "&entity=song&limit=25" : "&entity=song";
    const lookupRes = await fetch(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(lookupId)}${entityParam}`
    );
    if (lookupRes.ok) {
      const data = (await lookupRes.json()) as {
        results?: Array<{
          wrapperType?: string;
          kind?: string;
          trackName?: string;
          artistName?: string;
          collectionName?: string;
          artworkUrl100?: string;
        }>;
      };
      const results = data.results ?? [];
      if (results.length > 0) {
        const first = results[0];
        const artwork = (first.artworkUrl100 || "").replace(
          "100x100bb",
          "600x600bb"
        );
        const tracks: ParsedSourceTrack[] = results
          .filter((r) => r.wrapperType === "track" || r.kind === "song")
          .filter((r) => Boolean(r.trackName))
          .map((r) => ({
            title: r.trackName || "",
            artist: r.artistName || first.artistName || "",
            album: r.collectionName || first.collectionName || undefined,
          }));
        const title =
          entityKind === "artist"
            ? first.artistName || "Artista Apple Music"
            : entityKind === "album"
              ? first.collectionName || "Álbum Apple Music"
              : first.trackName || "Música Apple Music";
        return {
          sourcePlatform: "apple",
          entityKind,
          title,
          artistName: first.artistName || undefined,
          artworkUrl: artwork,
          tracks,
        };
      }
    }
  }

  // 2. Playlist (or fallback): fetch Apple Music page & parse serialized-server-data + ld+json
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    },
  });
  if (!res.ok) throw new Error("Não foi possível ler o link do Apple Music.");
  const html = await res.text();
  const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/i);
  const imgMatch = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const tracks: ParsedSourceTrack[] = [];
  let sourceTotal: number | undefined;
  let sourceComplete = false;
  const seen = new Set<string>();

  const serializedMatch = html.match(
    /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/i
  );
  if (serializedMatch?.[1]) {
    try {
      const json = JSON.parse(serializedMatch[1]);
      const ordered = readApplePlaylistItems(json);
      sourceTotal = ordered.total;
      if (ordered.tracks.length) {
        tracks.push(...ordered.tracks);
        sourceComplete =
          sourceTotal !== undefined && sourceTotal === tracks.length;
      } else extractTracksFromSerializedData(json, tracks, seen);
    } catch {
      // fallback to ld+json
    }
  }

  if (tracks.length === 0) {
    const jsonLdMatches = html.matchAll(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi
    );
    for (const m of jsonLdMatches) {
      try {
        const json = JSON.parse(m[1]);
        const items = json?.track ?? json?.tracks ?? [];
        if (Array.isArray(items)) {
          for (const item of items) {
            if (item?.name) {
              const t = String(item.name).trim();
              const a = String(
                item?.byArtist?.name ?? item?.author?.name ?? ""
              ).trim();
              const key = `${t.toLowerCase()}::${a.toLowerCase()}`;
              if (!seen.has(key)) {
                seen.add(key);
                tracks.push({ title: t, artist: a });
              }
            }
          }
        }
      } catch {
        // ignore malformed ld+json blocks
      }
    }
  }

  return {
    sourcePlatform: "apple",
    entityKind,
    title:
      titleMatch?.[1]
        ?.replace(/\s+(on|no)\s+Apple Music$/i, "")
        .replace(/&amp;/g, "&")
        .trim() || "Playlist Apple Music",
    artworkUrl: imgMatch?.[1] || "",
    tracks,
    sourceTotal,
    sourceComplete,
    sourceWarning: sourceComplete
      ? undefined
      : "A fonte não confirmou a leitura integral da playlist.",
  };
}
