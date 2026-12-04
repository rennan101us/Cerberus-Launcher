import type { DownloadSource, NxCloudAvailableGame, NxCompatibleGame } from "@types";
import { cleanPortalCardTitle, extractPortalSlugCandidates } from "../nx-core-parsers";
import { NxCloudScraperServiceLayer1 } from "./nx-scraper-layer-1";
import { TITLE_ID_REGEX } from "./nx-scraper-shared";

export class NxCloudScraperServiceLayer2 extends NxCloudScraperServiceLayer1 {
  public static parsePayload(
    payload: string,
    baseUrl: string,
    source: DownloadSource,
    byTid: Map<string, NxCompatibleGame>,
    byNorm: Map<string, NxCompatibleGame>,
    matches: Record<string, NxCloudAvailableGame>
  ): void {
    // 1. Try JSON manifest (Switch JSON or Hydra-like JSON)
    const trimmed = payload.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const json = JSON.parse(trimmed) as unknown;
        const items: Record<string, unknown>[] = Array.isArray(json)
          ? (json as Record<string, unknown>[])
          : json &&
              typeof json === "object" &&
              Array.isArray((json as Record<string, unknown>).games)
            ? ((json as Record<string, unknown>).games as Record<
                string,
                unknown
              >[])
            : json &&
                typeof json === "object" &&
                Array.isArray((json as Record<string, unknown>).downloads)
              ? ((json as Record<string, unknown>).downloads as Record<
                  string,
                  unknown
                >[])
              : [];

        let foundAny = false;
        for (const dict of items) {
          const title = String(dict.title || dict.name || "");
          const tid = String(
            dict.titleId || dict.title_id || dict.id || ""
          ).toUpperCase();
          const uris = Array.isArray(dict.uris) ? dict.uris : [];
          const url = String(
            dict.url || dict.downloadUrl || dict.magnet || uris[0] || ""
          );
          const version = String(dict.version || "");
          const size = String(dict.size || dict.fileSize || "");
          if (!url) continue;

          const target =
            (tid && byTid.get(tid)) || byNorm.get(this.normalizeTitle(title));
          if (target) {
            foundAny = true;
            matches[target.titleId] = {
              titleId: target.titleId,
              gameTitle: target.title,
              matchedVersion: version || target.versionTested,
              downloadURL: url,
              isTorrent: url.startsWith("magnet:") || url.endsWith(".torrent"),
              fileSizeFormatted: size,
              sourceId: source.id,
              sourceName: source.name,
            };
          }
        }
        if (foundAny) return;
      } catch {
        // Fallback to HTML parsing
      }
    }

    // 2. HTML / Portal / Open directory scraping
    const anchorRegex =
      /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let match: RegExpExecArray | null;
    while ((match = anchorRegex.exec(payload)) !== null) {
      const link = match[1].trim();
      const innerHtml = match[2];
      const cleanText = cleanPortalCardTitle(innerHtml);

      const lowerLink = link.toLowerCase();
      const isGameFile =
        lowerLink.endsWith(".nsp") ||
        lowerLink.endsWith(".xci") ||
        lowerLink.endsWith(".nsz") ||
        lowerLink.endsWith(".nup") ||
        lowerLink.endsWith(".zip") ||
        lowerLink.endsWith(".7z") ||
        lowerLink.startsWith("magnet:?xt=");
      const isGamePortal =
        lowerLink.includes("/game/") ||
        lowerLink.includes("/rom/") ||
        lowerLink.includes("/switch/") ||
        lowerLink.includes("/switch2/") ||
        lowerLink.includes("/games/") ||
        lowerLink.includes("/nintendo-switch-roms/");

      if (!isGameFile && !isGamePortal) continue;

      let resolvedUrl = link;
      if (
        !link.startsWith("http://") &&
        !link.startsWith("https://") &&
        !link.startsWith("magnet:")
      ) {
        try {
          resolvedUrl = new URL(link, baseUrl).toString();
        } catch {
          resolvedUrl = link;
        }
      }

      const tidMatch = TITLE_ID_REGEX.exec(`${link} ${cleanText}`);
      const foundTid = tidMatch?.[1]?.toUpperCase();

      let target = cleanText
        ? this.findBestCompatMatch(cleanText, byTid, byNorm, foundTid)
        : foundTid
          ? byTid.get(foundTid)
          : undefined;

      if (!target) {
        const slugCandidates = extractPortalSlugCandidates(link);
        for (const slugCandidate of slugCandidates) {
          target = this.findBestCompatMatch(slugCandidate, byTid, byNorm);
          if (target) break;
        }
      }

      if (target && !matches[target.titleId]) {
        const isTorrent =
          resolvedUrl.startsWith("magnet:") ||
          resolvedUrl.endsWith(".torrent") ||
          baseUrl.includes("blueroms.ws") ||
          resolvedUrl.includes("blueroms.ws");

        const sizeMatch = /(\d+(?:\.\d+)?\s*(?:GB|MB))/i.exec(innerHtml);
        const fileSizeFormatted = sizeMatch ? sizeMatch[1].toUpperCase() : "";

        matches[target.titleId] = {
          titleId: target.titleId,
          gameTitle: target.title,
          matchedVersion: target.versionTested,
          downloadURL: resolvedUrl,
          isTorrent,
          fileSizeFormatted,
          sourceId: source.id,
          sourceName: source.name,
        };
      }
    }
  }
}
