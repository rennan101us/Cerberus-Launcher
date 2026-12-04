import { SUPPORTED_HOSTER_SNIPPETS, FREE_DIRECT_HOSTER_SNIPPETS, API_SUPPORTED_GATED_HOSTERS, SLOW_GATED_HOSTERS } from "./nx-core-parsers-part-4.js";

export function extractRomsHqDownloadLinks(
  html: string,
  baseUrl: string
): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const addLink = (raw: string) => {
    const trimmed = raw.trim();
    if (
      !trimmed ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("javascript:")
    )
      return;
    let resolved = trimmed;
    if (
      !trimmed.startsWith("magnet:") &&
      !trimmed.startsWith("http://") &&
      !trimmed.startsWith("https://")
    ) {
      try {
        resolved = new URL(trimmed, baseUrl).toString();
      } catch {
        return;
      }
    }
    if (!seen.has(resolved)) {
      seen.add(resolved);
      found.push(resolved);
    }
  };

  const magnetRe = /(["'])(magnet:\?xt=urn:btih:[^"'\s<>]+)\1/gi;
  let m: RegExpExecArray | null;
  while ((m = magnetRe.exec(html)) !== null) {
    addLink(m[2].replace(/&amp;/g, "&"));
  }

  const hrefRe = /(?:href|data-url|data-href)=["']([^"']+)["']/gi;
  while ((m = hrefRe.exec(html)) !== null) {
    const link = m[1].replace(/&amp;/g, "&").trim();
    const lower = link.toLowerCase();
    if (
      lower.startsWith("magnet:") ||
      /\.(torrent|nsp|nsz|xci|xcz|nup|zip|7z|rar)(\?|#|$)/i.test(lower) ||
      SUPPORTED_HOSTER_SNIPPETS.some((h) => lower.includes(h))
    ) {
      addLink(link);
    }
  }

  // Prioritize:
  // 0: magnet
  // 1: .torrent
  // 2: direct ROM/archive URLs that are NOT landing pages on known hosters
  // 3: free no-auth direct hosters (FileKeeper, Gofile, PixelDrain, MediaFire, etc.)
  // 4: auth/captcha-gated hosters (Datanodes, VikingFile, 1fichier)
  // Also deprioritize standalone "_emulator" archives and updates below Base_Game archives.
  const scoreUrl = (u: string): number => {
    const l = u.toLowerCase();
    const penalty =
      l.includes("_emulator") || l.includes("-emulator")
        ? 20
        : l.includes("_update") || l.includes("-update")
          ? 2
          : 0;
    if (l.startsWith("magnet:")) return 0 + penalty;
    if (l.endsWith(".torrent")) return 1 + penalty;
    const isFreeHoster = FREE_DIRECT_HOSTER_SNIPPETS.some((h) => l.includes(h));
    const isApiGatedHoster = API_SUPPORTED_GATED_HOSTERS.some((h) =>
      l.includes(h)
    );
    const isSlowGatedHoster = SLOW_GATED_HOSTERS.some((h) => l.includes(h));
    if (
      !isFreeHoster &&
      !isApiGatedHoster &&
      !isSlowGatedHoster &&
      /\.(nsp|nsz|xci|xcz|nup|zip|7z|rar)(\?|#|$)/i.test(l)
    ) {
      return 2 + penalty;
    }
    if (isFreeHoster) return 3 + penalty;
    if (isApiGatedHoster) return 5 + penalty;
    if (isSlowGatedHoster) return 6 + penalty;
    return 8 + penalty;
  };
  return found.sort((a, b) => scoreUrl(a) - scoreUrl(b));
}
