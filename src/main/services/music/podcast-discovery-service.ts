import type {
  MusicPodcastChannel,
  MusicPodcastDetails,
  MusicPodcastEpisode,
  MusicPodcastShelf,
} from "../../../types/ipc/music.ipc.types";
import { isPoliticalPodcast } from "./podcast-filter";
import {
  parseYoutubeTracks,
  readYoutubeInitialData,
} from "./youtube-search-parser";

interface ItunesPodcastResult {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  country?: string;
}

const CURATED_BR_GAMES: MusicPodcastChannel[] = [
  { id: "pod-flow-games", name: "Flow Games", author: "Flow Games", artworkUrl: "", country: "BR", category: "games", channelQuery: "Flow Games podcast episodio completo" },
  { id: "pod-jogabilidade", name: "Jogabilidade", author: "Jogabilidade", artworkUrl: "", country: "BR", category: "games", channelQuery: "Jogabilidade podcast games" },
  { id: "pod-nautilus", name: "Nautilus", author: "Nautilus", artworkUrl: "", country: "BR", category: "games", channelQuery: "Nautilus podcast games" },
  { id: "pod-99vidas", name: "99Vidas", author: "99Vidas", artworkUrl: "", country: "BR", category: "games", channelQuery: "99Vidas podcast games" },
  { id: "pod-overloadr", name: "Overloadr", author: "Overloadr", artworkUrl: "", country: "BR", category: "games", channelQuery: "Overloadr MotherChip podcast games" },
];

const CURATED_BR_GEEK_ANIME: MusicPodcastChannel[] = [
  { id: "pod-nerdcast", name: "NerdCast", author: "Jovem Nerd", artworkUrl: "", country: "BR", category: "geek", channelQuery: "NerdCast Jovem Nerd games anime" },
  { id: "pod-mitsubukai", name: "Mitsubukai", author: "Mitsubukai", artworkUrl: "", country: "BR", category: "anime", channelQuery: "Mitsubukai anime podcast" },
  { id: "pod-intoxi", name: "Intoxi Anime", author: "Intoxi Anime", artworkUrl: "", country: "BR", category: "anime", channelQuery: "Intoxi Anime podcast" },
  { id: "pod-peeweecast", name: "PeeWeeCast", author: "Canal PeeWee", artworkUrl: "", country: "BR", category: "geek", channelQuery: "PeeWeeCast podcast" },
];

const PODCAST_SHELF_SPECS: Array<{
  id: string;
  title: string;
  term: string;
  country: string;
  category: MusicPodcastChannel["category"];
  curated?: MusicPodcastChannel[];
}> = [
  { id: "pod-br-games", title: "Games em destaque (Brasil)", term: "games videogame jogos", country: "BR", category: "games", curated: CURATED_BR_GAMES },
  { id: "pod-br-geek", title: "Geek, Anime & Cultura Pop", term: "nerd geek anime manga", country: "BR", category: "geek", curated: CURATED_BR_GEEK_ANIME },
  { id: "pod-br-mesa", title: "Mesacasts & Papo Gamer", term: "flow games mesacast podcast games", country: "BR", category: "mesacast" },
  { id: "pod-intl-games", title: "Podcasts Internacionais de Games", term: "video games podcast kinda funny ign", country: "US", category: "games" },
  { id: "pod-intl-anime", title: "Anime & Mangá pelo Mundo", term: "anime manga trash taste podcast", country: "US", category: "anime" },
  { id: "pod-retro-dev", title: "Retrogaming, Indie & Game Dev", term: "retro games indie game dev podcast", country: "BR", category: "games" },
  { id: "pod-esports", title: "RPG, Esports & Lore", term: "rpg mesa esports lore games podcast", country: "BR", category: "geek" },
];

async function searchItunesPodcasts(
  term: string,
  country = "BR",
  limit = 16,
  category: MusicPodcastChannel["category"] = "games",
  blockPolitical = true
): Promise<MusicPodcastChannel[]> {
  try {
    const url = `https://itunes.apple.com/search?media=podcast&entity=podcast&country=${encodeURIComponent(country)}&limit=${limit}&term=${encodeURIComponent(term)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ItunesPodcastResult[] };
    const seen = new Set<string>();
    const out: MusicPodcastChannel[] = [];
    for (const item of data.results ?? []) {
      const name = (item.collectionName || "").trim();
      const author = (item.artistName || name).trim();
      if (!name || !item.collectionId) continue;
      if (blockPolitical && isPoliticalPodcast(name, author)) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: `itunes-pod:${item.collectionId}`,
        name,
        author,
        artworkUrl: item.artworkUrl600 || item.artworkUrl100 || "",
        country: item.country || country,
        category,
        feedUrl: item.feedUrl,
        channelQuery: `${name} podcast episodio completo`,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function enrichCuratedPodcasts(
  curated: MusicPodcastChannel[]
): Promise<MusicPodcastChannel[]> {
  const results = await Promise.all(
    curated.map(async (pod) => {
      const found = await searchItunesPodcasts(
        pod.name,
        pod.country || "BR",
        3,
        pod.category,
        true
      );
      const match =
        found.find((f) =>
          f.name.toLowerCase().includes(pod.name.toLowerCase())
        ) || found[0];
      if (!match) return pod;
      return {
        ...pod,
        id: match.id,
        artworkUrl: match.artworkUrl || pod.artworkUrl,
        feedUrl: match.feedUrl || pod.feedUrl,
        author: match.author || pod.author,
      };
    })
  );
  return results.filter((p) => Boolean(p.artworkUrl || p.feedUrl));
}

export async function discoverPodcastsPage(
  page = 0,
  query?: string,
  blockPolitical = true
): Promise<MusicPodcastShelf[]> {
  const cleanQuery = query?.trim();
  if (cleanQuery) {
    const [br, us] = await Promise.all([
      searchItunesPodcasts(cleanQuery, "BR", 16, "games", blockPolitical),
      searchItunesPodcasts(cleanQuery, "US", 10, "games", blockPolitical),
    ]);
    const seen = new Set<string>();
    const combined = [...br, ...us].filter((p) => {
      const k = p.name.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return combined.length > 0
      ? [{ id: `pod-search-${cleanQuery}`, title: `Podcasts para “${cleanQuery}”`, podcasts: combined }]
      : [];
  }

  const safePage = Math.max(0, Math.floor(page));
  const perPage = safePage === 0 ? 3 : 2;
  const start = safePage === 0 ? 0 : 3 + (safePage - 1) * 2;
  const specs = Array.from({ length: perPage }, (_, idx) => {
    const specIdx = (start + idx) % PODCAST_SHELF_SPECS.length;
    return { spec: PODCAST_SHELF_SPECS[specIdx], offset: idx };
  });

  const shelves = await Promise.all(
    specs.map(async ({ spec, offset }): Promise<MusicPodcastShelf | null> => {
      const [curated, fetched] = await Promise.all([
        spec.curated ? enrichCuratedPodcasts(spec.curated) : Promise.resolve([]),
        searchItunesPodcasts(spec.term, spec.country, 14, spec.category, blockPolitical),
      ]);
      const seen = new Set<string>();
      const merged: MusicPodcastChannel[] = [];
      for (const p of [...curated, ...fetched]) {
        const k = p.name.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        merged.push(p);
      }
      if (merged.length === 0) return null;
      return {
        id: `${spec.id}-p${safePage}-${offset}`,
        title: spec.title,
        podcasts: merged.slice(0, 16),
      };
    })
  );

  return shelves.filter((s): s is MusicPodcastShelf => s !== null);
}

function parseRssAudioEpisodes(
  xml: string,
  podcast: MusicPodcastChannel
): MusicPodcastEpisode[] {
  const items = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  const episodes: MusicPodcastEpisode[] = [];
  for (let i = 0; i < items.length; i++) {
    const block = items[i];
    const title = (
      block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] ?? ""
    )
      .replace(/<[^>]+>/g, "")
      .trim();
    const audioUrl =
      block.match(/<enclosure[^>]+url=["']([^"']+)["']/i)?.[1] ?? "";
    const pubRaw =
      block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]?.trim() ?? "";
    const durRaw =
      block.match(/<itunes:duration>([\s\S]*?)<\/itunes:duration>/i)?.[1]?.trim() ?? "";
    const guid =
      block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i)?.[1]?.trim() ??
      `${podcast.id}-ep-${i}`;
    if (!title) continue;

    let durationSec = 0;
    if (/^\d+$/.test(durRaw)) {
      durationSec = Number(durRaw);
    } else if (durRaw.includes(":")) {
      const parts = durRaw.split(":").map(Number);
      if (parts.length === 3) durationSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
      else if (parts.length === 2) durationSec = parts[0] * 60 + parts[1];
    }

    const parsedDate = pubRaw ? Date.parse(pubRaw) : NaN;
    episodes.push({
      id: `rss:${podcast.id}:${guid.slice(-32)}`,
      podcastId: podcast.id,
      podcastName: podcast.name,
      title,
      artworkUrl: podcast.artworkUrl,
      durationSec,
      publishedAt: Number.isFinite(parsedDate)
        ? new Date(parsedDate).toISOString()
        : undefined,
      format: "audio",
      audioUrl: audioUrl || undefined,
    });
  }

  // Sort newest first; undated episodes go at the end
  return episodes.sort((a, b) => {
    if (a.publishedAt && b.publishedAt) {
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    }
    if (a.publishedAt) return -1;
    if (b.publishedAt) return 1;
    return 0;
  });
}

async function fetchYoutubePodcastVideos(
  podcast: MusicPodcastChannel,
  limit = 20
): Promise<MusicPodcastEpisode[]> {
  try {
    const query = podcast.channelQuery || `${podcast.name} podcast video episodio`;
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=CAI%253D`,
      {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        },
        signal: AbortSignal.timeout(12000),
      }
    );
    if (!res.ok) return [];
    const tracks = parseYoutubeTracks(
      readYoutubeInitialData(await res.text()),
      limit
    );
    return tracks
      .filter((t) => t.durationSec >= 300 || t.durationSec === 0)
      .map((t) => ({
        id: t.id,
        podcastId: podcast.id,
        podcastName: podcast.name,
        title: t.title,
        artworkUrl: t.artworkUrl || podcast.artworkUrl,
        durationSec: t.durationSec,
        format: "video" as const,
        videoUrl: `https://www.youtube.com/watch?v=${t.id}`,
      }));
  } catch {
    return [];
  }
}

export async function getPodcastDetails(
  podcast: MusicPodcastChannel,
  page = 0
): Promise<MusicPodcastDetails> {
  const pageSize = 25;
  const safePage = Math.max(0, Math.floor(page));
  let allAudio: MusicPodcastEpisode[] = [];
  let partialWarning: string | undefined;

  const [rssRes, videoEpisodes] = await Promise.all([
    podcast.feedUrl
      ? fetch(podcast.feedUrl, { signal: AbortSignal.timeout(12000) })
          .then((r) => (r.ok ? r.text() : ""))
          .catch(() => {
            partialWarning = "Feed de áudio temporariamente indisponível.";
            return "";
          })
      : Promise.resolve(""),
    fetchYoutubePodcastVideos(podcast, (safePage + 1) * 18),
  ]);

  if (rssRes) {
    allAudio = parseRssAudioEpisodes(rssRes, podcast);
  }

  const audioSlice = allAudio.slice(0, (safePage + 1) * pageSize);
  return {
    podcast,
    audioEpisodes: audioSlice,
    videoEpisodes,
    hasMoreAudio: allAudio.length > audioSlice.length,
    hasMoreVideo: videoEpisodes.length >= (safePage + 1) * 18,
    partialWarning,
  };
}

export async function getSavedPodcastsFeed(
  savedPodcasts: MusicPodcastChannel[]
): Promise<MusicPodcastEpisode[]> {
  if (savedPodcasts.length === 0) return [];
  const batches = await Promise.all(
    savedPodcasts.slice(0, 8).map(async (pod) => {
      const details = await getPodcastDetails(pod, 0);
      return [
        ...details.videoEpisodes.slice(0, 2),
        ...details.audioEpisodes.slice(0, 2),
      ];
    })
  );
  const combined = batches.flat();
  return combined.sort((a, b) => {
    if (a.publishedAt && b.publishedAt) {
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    }
    if (a.publishedAt) return -1;
    if (b.publishedAt) return 1;
    return 0;
  });
}
