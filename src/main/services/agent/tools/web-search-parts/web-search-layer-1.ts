import { SOURCE_TIMEOUT_MS, USER_AGENT } from "./web-search-shared";
import type { WebSearchResult, CacheEntry } from "./web-search-shared";

export class WebSearchHelperLayer1 {
  protected static cache = new Map<string, CacheEntry>();

  public static clearCache(): void {
    this.cache.clear();
  }

  public static optimizeSearchQuery(rawText: string, contextEntity?: string): string {
    let cleaned = rawText
      .replace(/^(e\s+a[ií]|oi|ol[aá]|hey|ei)\s*(cerberus)?[,!?. ]*/i, "")
      .replace(
        /\b(cerberus|por favor|me\s+(fale|fala|diz|diga|conta|conte|explica|explique)|voc[êe]\s+sabe|o que voc[êe] acha|quero saber|sobre\s+o|sobre\s+a|como\s+est[aá]\s+o|como\s+est[aá]\s+a|quais\s+as\s+novidades\s+d[eo]s?)\b/gi,
        " "
      )
      .replace(/[?!]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleaned) cleaned = rawText.trim();

    if (
      contextEntity &&
      !cleaned.toLowerCase().includes(contextEntity.toLowerCase()) &&
      cleaned.length < 60
    ) {
      cleaned = `${contextEntity} ${cleaned}`.trim();
    }

    return cleaned.slice(0, 120);
  }

  protected static extractXmlTag(xml: string, tag: string): string {
    const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
    const match = regex.exec(xml);
    if (!match) return "";
    return match[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim();
  }

  protected static stripHtml(str: string): string {
    return str
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  public static parseGoogleNewsRss(xml: string, maxResults = 3): WebSearchResult[] {
    const results: WebSearchResult[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;

    while ((match = itemRegex.exec(xml)) !== null && results.length < maxResults) {
      const itemXml = match[1];
      const rawTitle = this.extractXmlTag(itemXml, "title");
      const link = this.extractXmlTag(itemXml, "link");
      const pubDateRaw = this.extractXmlTag(itemXml, "pubDate");
      const sourceTag = this.extractXmlTag(itemXml, "source");
      const descriptionRaw = this.extractXmlTag(itemXml, "description");

      const title = this.stripHtml(rawTitle);
      if (!title) continue;

      let pubDate = "";
      if (pubDateRaw) {
        const parsedDate = new Date(pubDateRaw);
        if (!Number.isNaN(parsedDate.getTime())) {
          pubDate = parsedDate.toISOString().split("T")[0];
        } else {
          pubDate = pubDateRaw.slice(0, 16);
        }
      }

      const source = this.stripHtml(sourceTag) || "Google News";
      const cleanDesc = this.stripHtml(descriptionRaw);
      const snippet =
        cleanDesc && cleanDesc.toLowerCase() !== title.toLowerCase()
          ? cleanDesc.slice(0, 220)
          : `Notícia publicada por ${source}${pubDate ? ` em ${pubDate}` : ""}.`;

      results.push({
        title,
        snippet,
        url: link || "",
        source,
        publishedAt: pubDate || undefined,
      });
    }

    return results;
  }

  public static async fetchGoogleNewsRss(
    query: string,
    hl: string,
    gl: string,
    ceid: string
  ): Promise<WebSearchResult[]> {
    try {
      const q = encodeURIComponent(query);
      const url = `https://news.google.com/rss/search?q=${q}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return this.parseGoogleNewsRss(xml, 3);
    } catch {
      return [];
    }
  }

  public static async fetchWikipediaSummary(
    query: string,
    lang: "pt" | "en"
  ): Promise<WebSearchResult[]> {
    try {
      const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=1&format=json&srlimit=2`;
      const res = await fetch(searchUrl, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
      });
      if (!res.ok) return [];
      const data = await res.json();
      const hits = data?.query?.search;
      if (!Array.isArray(hits) || hits.length === 0) return [];

      const topHit = hits[0];
      const pageTitle = topHit.title;
      const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle.replace(/ /g, "_"))}`;
      const sumRes = await fetch(summaryUrl, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
      });

      if (sumRes.ok) {
        const sumData = await sumRes.json();
        const extract = (sumData?.extract || "").trim();
        if (extract) {
          return [
            {
              title: `${sumData.title || pageTitle} (Wikipedia ${lang.toUpperCase()})`,
              snippet: extract.slice(0, 320),
              url:
                sumData?.content_urls?.desktop?.page ||
                `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pageTitle)}`,
              source: `Wikipedia (${lang.toUpperCase()})`,
              publishedAt: sumData?.timestamp ? sumData.timestamp.slice(0, 10) : undefined,
            },
          ];
        }
      }

      const fallbackSnippet = this.stripHtml(topHit.snippet || "");
      if (!fallbackSnippet) return [];
      return [
        {
          title: `${pageTitle} (Wikipedia ${lang.toUpperCase()})`,
          snippet: fallbackSnippet.slice(0, 260),
          url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pageTitle)}`,
          source: `Wikipedia (${lang.toUpperCase()})`,
        },
      ];
    } catch {
      return [];
    }
  }

  public static async fetchSteamStoreMatch(query: string): Promise<WebSearchResult[]> {
    try {
      const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=portuguese&cc=BR`;
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
      });
      if (!res.ok) return [];
      const json = await res.json();
      const items = json?.items;
      if (!Array.isArray(items) || items.length === 0) return [];

      const top = items[0];
      const priceText = top.price?.final
        ? `R$ ${(top.price.final / 100).toFixed(2)}`
        : "Gratuito ou preço sob consulta na loja";
      return [
        {
          title: `${top.name} (Página Oficial na Steam)`,
          snippet: `Título listado oficialmente na Steam Store (AppID ${top.id}). Preço/Status atual: ${priceText}.`,
          url: `https://store.steampowered.com/app/${top.id}`,
          source: "Steam Store API",
        },
      ];
    } catch {
      return [];
    }
  }
}
