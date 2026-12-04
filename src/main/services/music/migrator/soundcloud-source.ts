import type { ParsedSourcePlaylist, ParsedSourceTrack } from "./source-parsers";

export async function parseSoundCloudUrl(
  url: string
): Promise<ParsedSourcePlaylist> {
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
    },
  });
  if (!res.ok) {
    throw new Error("Não foi possível acessar o link do SoundCloud.");
  }
  const html = await res.text();
  const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/i);
  const imgMatch = html.match(/<meta property="og:image" content="([^"]+)"/i);

  const tracks: ParsedSourceTrack[] = [];
  const seen = new Set<string>();
  let title =
    titleMatch?.[1]?.replace(/&amp;/g, "&").trim() || "Playlist SoundCloud";
  let artworkUrl = imgMatch?.[1] || "";
  let sourceTotal: number | undefined;

  // Parse window.__sc_hydration JSON
  const hydMatch = html.match(
    /window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);\s*<\/script>/
  );
  if (hydMatch?.[1]) {
    try {
      const hydration = JSON.parse(hydMatch[1]) as Array<{
        hydratable?: string;
        data?: Record<string, unknown>;
      }>;
      for (const entry of hydration) {
        if (entry.hydratable === "playlist" && entry.data) {
          if (typeof entry.data.track_count === "number")
            sourceTotal = entry.data.track_count;
          if (typeof entry.data.title === "string") title = entry.data.title;
          if (typeof entry.data.artwork_url === "string") {
            artworkUrl = entry.data.artwork_url.replace("-large", "-t500x500");
          }
          const rawTracks = Array.isArray(entry.data.tracks)
            ? (entry.data.tracks as Array<Record<string, unknown>>)
            : [];
          for (const t of rawTracks) {
            const tTitle = typeof t.title === "string" ? t.title.trim() : "";
            const user = t.user as Record<string, unknown> | undefined;
            const tArtist =
              typeof user?.username === "string" ? user.username.trim() : "";
            if (!tTitle) continue;
            const key = `${tTitle.toLowerCase()}::${tArtist.toLowerCase()}`;
            seen.add(key);
            tracks.push({ title: tTitle, artist: tArtist });
          }
        } else if (entry.hydratable === "sound" && entry.data) {
          const tTitle =
            typeof entry.data.title === "string" ? entry.data.title.trim() : "";
          const user = entry.data.user as Record<string, unknown> | undefined;
          const tArtist =
            typeof user?.username === "string" ? user.username.trim() : "";
          if (tTitle) {
            title = tTitle;
            const key = `${tTitle.toLowerCase()}::${tArtist.toLowerCase()}`;
            if (!seen.has(key)) {
              seen.add(key);
              tracks.push({ title: tTitle, artist: tArtist });
            }
          }
        }
      }
    } catch {
      // fallback below
    }
  }

  // Fallback: extract track links from noscript / article tags on profile or set pages
  if (tracks.length === 0) {
    const itemRegex =
      /<a itemprop="url" href="\/([^/]+)\/([^"]+)">([^<]+)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(html)) !== null && tracks.length < 40) {
      const [, userSlug, , rawTitle] = m;
      const tTitle = rawTitle.replace(/&amp;/g, "&").trim();
      const tArtist = userSlug.replace(/-/g, " ").trim();
      const key = `${tTitle.toLowerCase()}::${tArtist.toLowerCase()}`;
      if (tTitle && !seen.has(key)) {
        seen.add(key);
        tracks.push({ title: tTitle, artist: tArtist });
      }
    }
  }

  if (tracks.length === 0 && titleMatch?.[1]) {
    tracks.push({ title, artist: "" });
  }

  return {
    sourcePlatform: "soundcloud",
    entityKind:
      url.includes("/sets/") || tracks.length > 1 ? "playlist" : "song",
    title,
    artworkUrl,
    tracks,
    sourceTotal,
    sourceComplete: sourceTotal !== undefined && sourceTotal === tracks.length,
    sourceWarning:
      sourceTotal !== undefined && sourceTotal === tracks.length
        ? undefined
        : "O SoundCloud não confirmou a leitura de todas as faixas. Existem itens ainda não carregados.",
  };
}
