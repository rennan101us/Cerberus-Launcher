import type {
  CrossOverGraphicsBackend,
  CrossOverSyncMode,
  MacCompatibilityComment,
  MacCompatibilityRating,
  MacCompatibilityReport,
} from "@types";
import { CrossOverCompatibilityServiceLayer2 } from "./crossover-compat-layer-2";
import {
  normalizeTitle,
  toWikiSlug,
  fetchTextWithTimeout,
  fetchJsonWithTimeout,
  parseRatingLabel,
} from "./crossover-compat-shared";

export class CrossOverCompatibilityServiceLayer3 extends CrossOverCompatibilityServiceLayer2 {
  protected static async fetchCodeWeaversData(gameTitle: string): Promise<{
    found: boolean;
    url: string;
    ratingLabel: string | null;
    rating: MacCompatibilityRating;
  }> {
    const searchUrl = `https://www.codeweavers.com/compatibility?name=${encodeURIComponent(gameTitle)}`;
    try {
      const html = await fetchTextWithTimeout(searchUrl, 8_000);
      if (!html) {
        return {
          found: false,
          url: searchUrl,
          ratingLabel: null,
          rating: "UNKNOWN",
        };
      }

      const normalizedTarget = normalizeTitle(gameTitle);
      const linkRegex =
        /<a\s+href="(\/compatibility\/crossover\/[^"]+)"[^>]*>([^<]+)<\/a>/gi;
      let match: RegExpExecArray | null;
      let bestUrl: string | null = null;

      while ((match = linkRegex.exec(html)) !== null) {
        const href = match[1];
        const text = match[2].trim();
        const normText = normalizeTitle(text);
        if (normText === normalizedTarget) {
          bestUrl = `https://www.codeweavers.com${href}`;
          break;
        }
        if (
          !bestUrl &&
          (normText.includes(normalizedTarget) ||
            normalizedTarget.includes(normText))
        ) {
          bestUrl = `https://www.codeweavers.com${href}`;
        }
      }

      if (!bestUrl) {
        return {
          found: false,
          url: searchUrl,
          ratingLabel: null,
          rating: "UNKNOWN",
        };
      }

      // Try to extract star rating from row surrounding the link in search table
      const slugPart = bestUrl.replace("https://www.codeweavers.com", "");
      const rowIdx = html.indexOf(slugPart);
      let ratingLabel: string | null = null;
      let rating: MacCompatibilityRating = "UNKNOWN";

      if (rowIdx !== -1) {
        const snippet = html.slice(rowIdx, rowIdx + 600);
        const starsMatch = snippet.match(/(\d)\s*(?:out of 5|stars?)/i);
        const medalMatch = snippet.match(
          /\b(Platinum|Gold|Silver|Bronze|Garbage)\b/i
        );
        if (medalMatch) {
          ratingLabel = medalMatch[1];
          rating = parseRatingLabel(medalMatch[1]);
        } else if (starsMatch) {
          const stars = Number(starsMatch[1]);
          ratingLabel = `${stars}/5 Estrelas`;
          if (stars >= 5) rating = "PERFECT";
          else if (stars === 4) rating = "VERY_GOOD";
          else if (stars === 3) rating = "GOOD";
          else if (stars === 2) rating = "PLAYABLE";
          else rating = "UNPLAYABLE";
        }
      }

      return {
        found: true,
        url: bestUrl,
        ratingLabel,
        rating,
      };
    } catch {
      return {
        found: false,
        url: searchUrl,
        ratingLabel: null,
        rating: "UNKNOWN",
      };
    }
  }

  protected static async fetchAppleGamingWikiData(gameTitle: string): Promise<{
    found: boolean;
    url: string;
    ratingLabel: string | null;
    rating: MacCompatibilityRating;
    comment: MacCompatibilityComment | null;
  }> {
    const wikiSlug = toWikiSlug(gameTitle);
    const wikiUrl = `https://www.applegamingwiki.com/wiki/${encodeURIComponent(wikiSlug)}`;
    const apiUrl = `https://www.applegamingwiki.com/w/api.php?action=query&titles=${encodeURIComponent(wikiSlug)}&prop=revisions&rvslots=main&rvprop=content&format=json`;

    try {
      const res = await fetchJsonWithTimeout<{
        query?: {
          pages?: Record<
            string,
            {
              missing?: string;
              revisions?: Array<{ slots?: { main?: { "*"?: string } } }>;
            }
          >;
        };
      }>(apiUrl, 8_000);

      const pages = res?.query?.pages;
      if (!pages) {
        return {
          found: false,
          url: wikiUrl,
          ratingLabel: null,
          rating: "UNKNOWN",
          comment: null,
        };
      }

      const firstPage = Object.values(pages)[0];
      if (!firstPage || "missing" in firstPage) {
        return {
          found: false,
          url: wikiUrl,
          ratingLabel: null,
          rating: "UNKNOWN",
          comment: null,
        };
      }

      const wikitext = firstPage.revisions?.[0]?.slots?.main?.["*"] ?? "";
      const cxMatch = wikitext.match(/\|\s*crossover\s*=\s*([a-zA-Z0-9\s]+)/i);
      const cxNotesMatch = wikitext.match(
        /\|\s*crossover\s+notes\s*=\s*([^\n|}]+)/i
      );

      const ratingLabel = cxMatch?.[1]?.trim() ?? null;
      const rating = parseRatingLabel(ratingLabel);
      const cleanNotes = cxNotesMatch?.[1]
        ?.replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, a, b) => b || a)
        ?.replace(/''+/g, "")
        ?.trim();

      return {
        found: true,
        url: wikiUrl,
        ratingLabel,
        rating,
        comment: cleanNotes
          ? {
              id: `agw-${wikiSlug}`,
              source: "applegamingwiki",
              rating: rating !== "UNKNOWN" ? rating : null,
              text: cleanNotes,
              url: wikiUrl,
            }
          : null,
      };
    } catch {
      return {
        found: false,
        url: wikiUrl,
        ratingLabel: null,
        rating: "UNKNOWN",
        comment: null,
      };
    }
  }

  protected static inferRecommendedSettings(
    comments: MacCompatibilityComment[]
  ): MacCompatibilityReport["recommendedSettings"] {
    const joinedText = comments
      .map((c) => c.text)
      .join(" ")
      .toLowerCase();

    let graphicsBackend: CrossOverGraphicsBackend = "d3dmetal";
    const syncMode: CrossOverSyncMode = "msync";
    let rosettaAvx = true;
    const notes: string[] = [];

    const dxmtMentions = (joinedText.match(/\bdxmt\b/g) ?? []).length;
    const d3dMentions = (joinedText.match(/\bd3dmetal\b|\bgptk\b/g) ?? [])
      .length;
    const dxvkMentions = (joinedText.match(/\bdxvk\b/g) ?? []).length;

    if (dxmtMentions > d3dMentions && dxmtMentions > 0) {
      graphicsBackend = "dxmt";
      notes.push(
        "DXMT recomendado pelos relatos da comunidade para melhor estabilidade em DirectX 11."
      );
    } else if (dxvkMentions > d3dMentions && dxvkMentions > 1) {
      graphicsBackend = "dxvk";
      notes.push("DXVK reportado como mais estável para este título.");
    } else {
      graphicsBackend = "d3dmetal";
      notes.push(
        "D3DMetal (Apple Game Porting Toolkit) + MSync recomendados para máxima compatibilidade DirectX 11/12."
      );
    }

    if (joinedText.includes("metalfx") || joinedText.includes("dlss")) {
      notes.push(
        "Ative MetalFX, FSR ou DLSS (Quality) nas opções gráficas para estabilizar a taxa de quadros."
      );
    }
    if (joinedText.includes("frame gen")) {
      notes.push(
        "Se houver stutter com Frame Generation, prefira limitar o FPS internamente no jogo."
      );
    }
    if (joinedText.includes("avx")) {
      rosettaAvx = true;
      notes.push("Extensão Rosetta AVX recomendada para execução estável.");
    }

    return {
      graphicsBackend,
      syncMode,
      rosettaAvx,
      notes,
    };
  }
}
