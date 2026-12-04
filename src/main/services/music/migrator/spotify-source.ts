import type { ParsedSourcePlaylist } from "./source-parsers";

export async function parseSpotifyPlaylistUrl(
  url: string
): Promise<ParsedSourcePlaylist> {
  const match = url.match(/playlist\/([a-zA-Z0-9]+)/);
  if (!match) throw new Error("URL de playlist do Spotify inválida.");
  const embedUrl = `https://open.spotify.com/embed/playlist/${match[1]}`;
  const res = await fetch(embedUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
  });
  if (!res.ok)
    throw new Error("Não foi possível ler a playlist pública do Spotify.");
  const html = await res.text();
  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!nextDataMatch) {
    throw new Error(
      "Metadados públicos da playlist do Spotify não encontrados."
    );
  }
  const parsed = JSON.parse(nextDataMatch[1]);
  const entity = parsed?.props?.pageProps?.state?.data?.entity;
  const trackList: Array<{ title?: string; subtitle?: string }> =
    entity?.trackList ?? [];
  const tracks = trackList
    .filter((t) => t.title)
    .map((t) => ({
      title: t.title || "",
      artist: (t.subtitle || "").replace(/\u00a0/g, " ").trim(),
    }));
  return {
    sourcePlatform: "spotify",
    title: entity?.name || "Playlist Spotify",
    artworkUrl: entity?.coverArt?.sources?.[0]?.url || "",
    tracks,
    sourceTotal:
      typeof entity?.trackCount === "number" ? entity.trackCount : undefined,
    sourceComplete:
      typeof entity?.trackCount === "number" &&
      entity.trackCount === tracks.length,
    sourceWarning:
      typeof entity?.trackCount === "number" &&
      entity.trackCount === tracks.length
        ? undefined
        : "A prévia pública do Spotify não confirmou todas as faixas. A migração permanece parcial.",
  };
}
