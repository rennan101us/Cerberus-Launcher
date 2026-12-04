export type YouTubeMediaCategory = "game" | "show" | "movie" | "tv-show";

export interface YouTubeVideoResult {
  id: string;
  title: string;
  channel?: string;
  url: string;
  thumbnailUrl: string;
  category?: YouTubeMediaCategory;
}

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const ALLOWED_YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "music.youtube.com",
]);

export function isAllowedYouTubeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ALLOWED_YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function detectYouTubeMediaCategory(query: string): YouTubeMediaCategory {
  const normalized = query.toLowerCase();
  if (/^\/search-show\b|\b(show\s+ao\s+vivo|banda|concerto|live\s+concert|clipe\s+musical|m[uú]sica\s+ao\s+vivo)\b/i.test(normalized)) {
    return "show";
  }
  if (/^\/search-movie\b|\b(filme|movie|cinema|trailer\s+do\s+filme|cena\s+do\s+filme)\b/i.test(normalized)) {
    return "movie";
  }
  if (/^\/search-tv-show\b|\b(s[eé]rie|tv\s+show|seriado|temporada|epis[oó]dio|recap\s+da\s+s[eé]rie)\b/i.test(normalized)) {
    return "tv-show";
  }
  return "game";
}

export class YouTubeSearchHelper {
  /**
   * Busca vídeos exclusivamente no YouTube.
   * Por padrão foca em conteúdo relacionado a JOGOS, salvo quando categoria explícita
   * ("show", "movie", "tv-show") for solicitada.
   */
  public static async searchWalkthrough(
    game: string,
    query: string,
    maxResults = 3,
    category?: YouTubeMediaCategory
  ): Promise<YouTubeVideoResult[]> {
    try {
      const resolvedCategory = category ?? detectYouTubeMediaCategory(query);
      const cleanGame = game.trim();
      const isWalkthroughIntent =
        resolvedCategory === "game" &&
        /\b(walkthrough|detonado|guia|como\s+passar|boss|chefe|puzzle|enigma)\b/i.test(
          query
        );
      const cleanQuery = query
        .replace(
          /^\/(video|search-show|search-movie|search-tv-show)\b/gi,
          " "
        )
        .replace(
          /\b(mostr(e|a)|v[ií]deos?|youtube|assisti[rs]|por\s+favor|me\s+manda|quero\s+ver|qualquer)\b/gi,
          " "
        )
        .replace(/\s+/g, " ")
        .trim();

      let suffix = "";
      if (resolvedCategory === "game") {
        if (isWalkthroughIntent) {
          suffix = "gameplay walkthrough guide";
        } else if (!/\b(game|jogo|gameplay|trailer|review)\b/i.test(`${cleanGame} ${cleanQuery}`)) {
          suffix = "game gameplay";
        }
      } else if (resolvedCategory === "show") {
        suffix = "live concert show";
      } else if (resolvedCategory === "movie") {
        suffix = "official movie trailer scene";
      } else if (resolvedCategory === "tv-show") {
        suffix = "tv series trailer recap";
      }

      const rawSearch = `${cleanGame} ${cleanQuery} ${suffix}`
        .replace(/\s+/g, " ")
        .trim();
      const searchTerm = encodeURIComponent(rawSearch || "gaming trailer");
      const searchUrl = `https://www.youtube.com/results?search_query=${searchTerm}`;

      const res = await fetch(searchUrl, {
        headers: {
          "User-Agent": USER_AGENT,
          "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) return [];
      const html = await res.text();
      return this.parseYouTubeSearchResults(
        html,
        cleanGame || cleanQuery || "YouTube",
        maxResults
      ).map((item) => ({ ...item, category: resolvedCategory }));
    } catch {
      return [];
    }
  }

  public static parseYouTubeSearchResults(
    html: string,
    fallbackGameTitle = "Gameplay",
    maxResults = 3
  ): YouTubeVideoResult[] {
    if (!html) return [];
    const results: YouTubeVideoResult[] = [];
    const seenIds = new Set<string>();

    // Divide por blocos de videoRenderer para nunca misturar videoId de um vídeo com title de outro
    const chunks = html.split('"videoRenderer":{');
    for (let i = 1; i < chunks.length && results.length < maxResults; i++) {
      const slice = chunks[i].slice(0, 1800);
      const idMatch = /"videoId":"([a-zA-Z0-9_-]{11})"/.exec(slice);
      if (!idMatch) continue;
      const videoId = idMatch[1];
      if (seenIds.has(videoId)) continue;
      seenIds.add(videoId);

      const titleMatch =
        /"title":\{"runs":\[\{"text":"([^"]+)"\}/.exec(slice) ||
        /"title":\{"simpleText":"([^"]+)"\}/.exec(slice);
      const rawTitle = titleMatch ? this.decodeJsonText(titleMatch[1]) : "";
      results.push({
        id: videoId,
        title: rawTitle || `${fallbackGameTitle} (YouTube)`,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      });
    }

    // Fallback caso o layout do JSON embutido mude
    if (results.length < maxResults) {
      const idRegex = /"videoId":"([a-zA-Z0-9_-]{11})"/g;
      let match: RegExpExecArray | null;
      while ((match = idRegex.exec(html)) !== null && results.length < maxResults) {
        const videoId = match[1];
        if (seenIds.has(videoId)) continue;
        seenIds.add(videoId);
        results.push({
          id: videoId,
          title: `${fallbackGameTitle} - Walkthrough & Guia (YouTube)`,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        });
      }
    }

    return results;
  }

  private static decodeJsonText(text: string): string {
    return text
      .replace(/\\u0026/g, "&")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\")
      .trim();
  }
}
