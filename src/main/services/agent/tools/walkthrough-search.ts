export interface WalkthroughGuideResult {
  title: string;
  source: string;
  url: string;
  snippet: string;
  pageExcerpt?: string;
  isPrimarySource?: boolean;
}

export const PRIMARY_WALKTHROUGH_DOMAINS = ["ign.com", "polygon.com"] as const;

export const TRUSTED_WALKTHROUGH_SOURCES = [
  { domain: "ign.com/wikis", label: "IGN Wikis" },
  { domain: "polygon.com", label: "Polygon Guides" },
];

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

export class WalkthroughSearchHelper {
  /**
   * Busca orientações, detonados e macetes em sites especializados (IGN Wikis, Polygon, Eurogamer, Game8, etc.)
   * e extrai um resumo tático da página principal para enriquecer a resposta da Cerberus.
   */
  public static async searchGuides(
    game: string,
    query: string,
    maxResults = 4
  ): Promise<WalkthroughGuideResult[]> {
    const cleanGame = game.trim();
    const cleanQuery = query
      .replace(
        /\b(ajuda|macetes?|como\s+passar|dicas?|walkthroughs?|guias?|detonados?|passo\s+a\s+passo|estrat[eé]gias?|no\s+jogo|do\s+jogo|por\s+favor)\b/gi,
        " "
      )
      .replace(/\s+/g, " ")
      .trim();

    const coreTopic = `${cleanGame} ${cleanQuery}`.trim() || "game walkthrough guide";

    try {
      // Camada 1 (Estrita): busca prioritária exclusivamente em IGN e Polygon
      const primaryFilter = "site:ign.com/wikis OR site:ign.com OR site:polygon.com";
      const [primaryHtml, primaryRss] = await Promise.allSettled([
        this.fetchDuckDuckGoQuery(`${coreTopic} walkthrough (${primaryFilter})`),
        this.fetchGoogleNewsGuides(`${coreTopic} (site:ign.com OR site:polygon.com)`),
      ]);

      const combined: WalkthroughGuideResult[] = [];
      const seenUrls = new Set<string>();

      const pushUnique = (items: WalkthroughGuideResult[], isPrimary: boolean) => {
        for (const item of items) {
          const normUrl = item.url.toLowerCase().replace(/\/$/, "");
          if (!normUrl || seenUrls.has(normUrl)) continue;
          if (
            isPrimary &&
            !PRIMARY_WALKTHROUGH_DOMAINS.some((domain) => normUrl.includes(domain))
          ) {
            continue;
          }
          seenUrls.add(normUrl);
          combined.push({ ...item, isPrimarySource: isPrimary });
        }
      };

      if (primaryHtml.status === "fulfilled") {
        pushUnique(this.parseDuckDuckGoGuides(primaryHtml.value, cleanGame), true);
      }
      if (primaryRss.status === "fulfilled") {
        pushUnique(primaryRss.value, true);
      }

      // Camada 2 (Fallback): apenas se IGN e Polygon não retornarem nenhum resultado
      if (combined.length === 0) {
        const fallbackHtml = await this.fetchDuckDuckGoQuery(`${coreTopic} walkthrough guide`).catch(
          () => ""
        );
        if (fallbackHtml) {
          pushUnique(this.parseDuckDuckGoGuides(fallbackHtml, cleanGame), false);
        }
      }

      const topResults = combined.slice(0, maxResults);

      // Extrai conteúdo tático diretamente da página principal (IGN Wikis / Polygon / etc.)
      if (topResults.length > 0 && topResults[0].url.startsWith("http")) {
        const excerpt = await this.fetchGuidePageExcerpt(topResults[0].url);
        if (excerpt) {
          topResults[0].pageExcerpt = excerpt;
        }
      }

      return topResults;
    } catch {
      return [];
    }
  }

  /**
   * Formata os guias encontrados + trecho extraído da página para injeção no System Prompt
   */
  public static formatGuidesForPrompt(guides: WalkthroughGuideResult[]): string {
    if (!guides.length) return "";
    const lines = guides.map(
      (g, idx) =>
        `${idx + 1}. [${g.source}] ${g.title}: ${g.snippet} (URL: ${g.url})` +
        (g.pageExcerpt ? `\n   Trecho Extraído do Guia Oficial (${g.source}): "${g.pageExcerpt}"` : "")
    );
    return lines.join("\n");
  }

  public static identifySourceLabel(urlOrDomain: string): string {
    const lower = urlOrDomain.toLowerCase();
    if (lower.includes("ign.com/wikis")) return "IGN Wikis";
    if (lower.includes("ign.com")) return "IGN";
    if (lower.includes("polygon.com")) return "Polygon";
    if (lower.includes("eurogamer.net")) return "Eurogamer";
    if (lower.includes("game8.co")) return "Game8";
    if (lower.includes("fextralife.com")) return "Fextralife Wiki";
    if (lower.includes("gamefaqs")) return "GameFAQs";
    if (lower.includes("pcgamingwiki.com")) return "PCGamingWiki";
    if (lower.includes("strategywiki.org")) return "StrategyWiki";
    return urlOrDomain.replace(/^https?:\/\//, "").split("/")[0] || "Guia Oficial";
  }

  private static async fetchDuckDuckGoQuery(searchQuery: string): Promise<string> {
    const endpoint = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(searchQuery)}`;
    const response = await fetch(endpoint, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return "";
    return response.text();
  }

  public static parseDuckDuckGoGuides(
    html: string,
    fallbackGameTitle = "Jogo"
  ): WalkthroughGuideResult[] {
    if (!html) return [];
    const results: WalkthroughGuideResult[] = [];

    const titleRegex = /<h2 class="result__title">[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snippetRegex = /<a class="result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

    const rawEntries: Array<{ url: string; title: string }> = [];
    const snippets: string[] = [];

    let m: RegExpExecArray | null;
    while ((m = titleRegex.exec(html)) !== null) {
      rawEntries.push({
        url: this.unwrapDuckDuckGoUrl(m[1]),
        title: this.stripHtml(m[2]),
      });
    }
    while ((m = snippetRegex.exec(html)) !== null) {
      snippets.push(this.stripHtml(m[1]));
    }

    const count = Math.min(rawEntries.length, snippets.length, 4);
    for (let i = 0; i < count; i++) {
      const entry = rawEntries[i];
      const sourceLabel = this.identifySourceLabel(entry.url);
      const cleanTitle = entry.title || `${fallbackGameTitle}: Walkthrough (${sourceLabel})`;
      results.push({
        title: cleanTitle,
        source: sourceLabel,
        url: entry.url,
        snippet: (snippets[i] || "").slice(0, 240),
      });
    }

    return results;
  }

  private static async fetchGoogleNewsGuides(query: string): Promise<WalkthroughGuideResult[]> {
    try {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(3200),
      });
      if (!res.ok) return [];
      const xml = await res.text();

      const results: WalkthroughGuideResult[] = [];
      const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
      let match: RegExpExecArray | null;

      while ((match = itemRegex.exec(xml)) !== null && results.length < 3) {
        const block = match[1];
        const title = this.stripHtml(this.extractTag(block, "title"));
        const link = this.extractTag(block, "link");
        const sourceTag = this.stripHtml(this.extractTag(block, "source"));
        const desc = this.stripHtml(this.extractTag(block, "description"));
        if (!title || !link) continue;

        const sourceLabel = this.identifySourceLabel(sourceTag || link);
        results.push({
          title,
          source: sourceLabel,
          url: link,
          snippet: desc && desc !== title ? desc.slice(0, 220) : `Guia especializado publicado em ${sourceLabel}.`,
        });
      }
      return results;
    } catch {
      return [];
    }
  }

  /**
   * Lê a página de walkthrough (ex: IGN Wikis ou Polygon) e extrai os parágrafos úteis do detonado
   */
  public static async fetchGuidePageExcerpt(url: string): Promise<string> {
    if (!url || url.includes("news.google.com")) return "";
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return "";
      const html = await res.text();
      return this.extractReadableArticleExcerpt(html);
    } catch {
      return "";
    }
  }

  public static extractReadableArticleExcerpt(html: string, maxLength = 1100): string {
    if (!html) return "";
    const withoutScripts = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
      .replace(/<footer[\s\S]*?<\/footer>/gi, " ");

    const paragraphs: string[] = [];
    const pRegex = /<(?:p|li)[^>]*>([\s\S]*?)<\/(?:p|li)>/gi;
    let m: RegExpExecArray | null;

    while ((m = pRegex.exec(withoutScripts)) !== null) {
      const text = this.stripHtml(m[1]);
      if (
        text.length >= 45 &&
        !/cookie|privacy policy|terms of use|all rights reserved|sign in|newsletter/i.test(text)
      ) {
        paragraphs.push(text);
        if (paragraphs.join(" ").length >= maxLength) break;
      }
    }

    return paragraphs.join(" ").slice(0, maxLength).trim();
  }

  private static unwrapDuckDuckGoUrl(rawUrl: string): string {
    let url = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
    if (url.includes("uddg=")) {
      try {
        const parsed = new URL(url.startsWith("http") ? url : `https://duckduckgo.com${url}`);
        url = decodeURIComponent(parsed.searchParams.get("uddg") || url);
      } catch {}
    }
    return url;
  }

  private static extractTag(xml: string, tag: string): string {
    const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
    const m = regex.exec(xml);
    return m ? m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim() : "";
  }

  private static stripHtml(str: string): string {
    return str
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
  }
}
