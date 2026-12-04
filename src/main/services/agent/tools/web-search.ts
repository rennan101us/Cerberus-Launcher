import { WebSearchHelperLayer1 } from "./web-search-parts/web-search-layer-1";
import { SEARCH_CACHE_TTL_MS, SOURCE_TIMEOUT_MS, USER_AGENT } from "./web-search-parts/web-search-shared";
import type { WebSearchResult } from "./web-search-parts/web-search-shared";
export * from "./web-search-parts/web-search-shared";

export class WebSearchHelper extends WebSearchHelperLayer1 {
  public static parseHtmlResults(html: string, maxResults = 3): WebSearchResult[] {
    const results: WebSearchResult[] = [];
    const linkRegex = /<a class="result__url"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snippetRegex = /<a class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
    const titleRegex = /<h2 class="result__title">[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/gi;

    const titles: string[] = [];
    const snippets: string[] = [];
    const urls: string[] = [];

    let m: RegExpExecArray | null;
    while ((m = titleRegex.exec(html)) !== null) {
      titles.push(this.stripHtml(m[1]));
    }
    while ((m = snippetRegex.exec(html)) !== null) {
      snippets.push(this.stripHtml(m[1]));
    }
    while ((m = linkRegex.exec(html)) !== null) {
      let rawUrl = m[1].startsWith("//") ? `https:${m[1]}` : m[1];
      if (rawUrl.includes("uddg=")) {
        try {
          const parsed = new URL(rawUrl.startsWith("http") ? rawUrl : `https://duckduckgo.com${rawUrl}`);
          rawUrl = decodeURIComponent(parsed.searchParams.get("uddg") || rawUrl);
        } catch {}
      }
      urls.push(rawUrl);
    }

    const count = Math.min(titles.length, snippets.length, maxResults);
    for (let i = 0; i < count; i++) {
      if (titles[i] && snippets[i]) {
        results.push({
          title: titles[i],
          snippet: snippets[i],
          url: urls[i] || "",
          source: "Web Search",
        });
      }
    }

    return results;
  }

  public static async fetchDuckDuckGoHtml(
    query: string,
    maxResults = 3
  ): Promise<WebSearchResult[]> {
    try {
      const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
      });
      if (!res.ok) return [];
      const html = await res.text();
      return this.parseHtmlResults(html, maxResults);
    } catch {
      return [];
    }
  }

  public static async searchWeb(query: string, maxResults = 6): Promise<WebSearchResult[]> {
    const cleanQuery = this.optimizeSearchQuery(query);
    if (!cleanQuery) return [];

    const cacheKey = `${cleanQuery.toLowerCase()}::${maxResults}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL_MS) {
      return cached.results;
    }

    try {
      const [newsPt, newsEn, wikiEn, wikiPt, steam, ddg] = await Promise.allSettled([
        this.fetchGoogleNewsRss(cleanQuery, "pt-BR", "BR", "BR:pt-419"),
        this.fetchGoogleNewsRss(cleanQuery, "en-US", "US", "US:en"),
        this.fetchWikipediaSummary(cleanQuery, "en"),
        this.fetchWikipediaSummary(cleanQuery, "pt"),
        this.fetchSteamStoreMatch(cleanQuery),
        this.fetchDuckDuckGoHtml(cleanQuery, 3),
      ]);

      const combined: WebSearchResult[] = [];
      const seenTitles = new Set<string>();

      const pushUnique = (items: WebSearchResult[]) => {
        for (const item of items) {
          const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 45);
          if (!normTitle || seenTitles.has(normTitle)) continue;
          seenTitles.add(normTitle);
          combined.push(item);
        }
      };

      // 1. Wikipedia (fatos canônicos de consoles, jogos e datas oficiais)
      if (wikiPt.status === "fulfilled") pushUnique(wikiPt.value);
      if (wikiEn.status === "fulfilled") pushUnique(wikiEn.value);

      // 2. Steam Store (existência real, status de lançamento e preço)
      if (steam.status === "fulfilled") pushUnique(steam.value);

      // 3. Google News RSS (notícias datadas em tempo real em PT e EN)
      if (newsPt.status === "fulfilled") pushUnique(newsPt.value.slice(0, 3));
      if (newsEn.status === "fulfilled") pushUnique(newsEn.value.slice(0, 3));

      // 4. DuckDuckGo HTML (complemento de web geral, fóruns e wikis)
      if (ddg.status === "fulfilled") pushUnique(ddg.value);

      const finalResults = combined.slice(0, maxResults);
      if (finalResults.length > 0) {
        this.cache.set(cacheKey, { timestamp: Date.now(), results: finalResults });
      }
      return finalResults;
    } catch {
      return [];
    }
  }

  public static formatResultsForPrompt(results: WebSearchResult[]): string {
    if (!results.length) return "";
    return results
      .map((r) => {
        const metaParts: string[] = [];
        if (r.source) metaParts.push(r.source);
        if (r.publishedAt) metaParts.push(r.publishedAt);
        const metaTag = metaParts.length > 0 ? ` [${metaParts.join(" | ")}]` : "";
        return `• ${r.title}${metaTag}: ${r.snippet}${r.url ? ` (${r.url})` : ""}`;
      })
      .join("\n");
  }
}
