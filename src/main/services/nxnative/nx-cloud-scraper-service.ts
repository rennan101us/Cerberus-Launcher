import { getDownloadersForUri } from "@shared";
import { decodeBlueRomsDataLink, extractBlueRomsDownloadPath, extractNswpediaDownloadLinks, extractRomsHqDownloadLinks } from "./nx-core-parsers";
import { NxCloudScraperServiceLayer4 } from "./cloud-scraper/nx-scraper-layer-4";
import { FETCH_HEADERS, isCaptchaOrChallengeResponse, resolveCandidateUrl } from "./cloud-scraper/nx-scraper-shared";
import type { ResolvedSwitchDownloadLink } from "./cloud-scraper/nx-scraper-shared";
export * from "./cloud-scraper/nx-scraper-shared";

export class NxCloudScraperService extends NxCloudScraperServiceLayer4 {
  public static async resolveFinalDownloadLink(
    streamUrl: string
  ): Promise<ResolvedSwitchDownloadLink> {
    const trimmed = streamUrl.trim();
    if (!trimmed) {
      return {
        ok: false,
        fallbackBrowser: false,
        reason: "empty_url",
        url: streamUrl,
      };
    }

    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith("magnet:") ||
      getDownloadersForUri(trimmed).length > 0 ||
      /\.(nsp|nsz|nzs|xci|xcz|nup|zip|7z|rar|torrent)(\?|#|$)/i.test(lower)
    ) {
      return { ok: true, url: trimmed };
    }

    const fetchPage = async (url: string) => {
      const urlsToTry = [url];
      if (url.includes("://blueroms.ws/")) {
        urlsToTry.unshift(
          url.replace("://blueroms.ws/", "://www.blueroms.ws/")
        );
      }
      let lastErr: unknown;
      for (const candidateUrl of urlsToTry) {
        try {
          const resp = await fetch(candidateUrl, {
            headers: FETCH_HEADERS,
            signal: AbortSignal.timeout(12000),
          });
          const text = await resp.text();
          return { status: resp.status, text, finalUrl: candidateUrl };
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr;
    };

    try {
      const first = await fetchPage(trimmed);

      // 1. BlueRoms 2-hop resolution (game page -> /download/... -> base64 data-link magnet)
      if (lower.includes("blueroms.ws")) {
        const directB64 = decodeBlueRomsDataLink(first.text);
        if (directB64) {
          return {
            ok: true,
            url: resolveCandidateUrl(directB64, first.finalUrl),
          };
        }
        const dlPath = extractBlueRomsDownloadPath(first.text);
        if (dlPath) {
          const dlUrl = resolveCandidateUrl(dlPath, first.finalUrl);
          const second = await fetchPage(dlUrl);
          const decoded = decodeBlueRomsDataLink(second.text);
          if (decoded) {
            return {
              ok: true,
              url: resolveCandidateUrl(decoded, second.finalUrl),
            };
          }
          const generic = extractRomsHqDownloadLinks(
            second.text,
            second.finalUrl
          );
          if (generic.length > 0) {
            return { ok: true, url: generic[0], allCandidates: generic };
          }
          if (isCaptchaOrChallengeResponse(second.status, second.text)) {
            return {
              ok: false,
              fallbackBrowser: true,
              reason: "captcha_or_challenge",
              url: dlUrl,
            };
          }
        }
      }

      // 2. NSWPedia 3-hop resolution (game page -> /download/<slug> -> /download/<slug>/download_list -> id="download-link")
      if (lower.includes("nswpedia.com")) {
        const extracted = extractNswpediaDownloadLinks(
          first.text,
          first.finalUrl
        );
        if (extracted.directLinks.length > 0) {
          return {
            ok: true,
            url: resolveCandidateUrl(extracted.directLinks[0], first.finalUrl),
            allCandidates: extracted.directLinks,
          };
        }

        // Check downloadListPages directly if present on Hop 1
        for (const listUrl of extracted.downloadListPages.slice(0, 2)) {
          const listResp = await fetchPage(listUrl);
          const listExtracted = extractNswpediaDownloadLinks(
            listResp.text,
            listResp.finalUrl
          );
          if (listExtracted.directLinks.length > 0) {
            return {
              ok: true,
              url: resolveCandidateUrl(
                listExtracted.directLinks[0],
                listResp.finalUrl
              ),
              allCandidates: listExtracted.directLinks,
            };
          }
          const listHosters = extractRomsHqDownloadLinks(
            listResp.text,
            listResp.finalUrl
          );
          if (listHosters.length > 0) {
            return {
              ok: true,
              url: listHosters[0],
              allCandidates: listHosters,
            };
          }
        }

        // Follow Hop 2 (/download/<slug>) and then Hop 3 (/download/<slug>/download_list)
        for (const dlPageUrl of extracted.downloadPages.slice(0, 2)) {
          const dlResp = await fetchPage(dlPageUrl);
          const dlExtracted = extractNswpediaDownloadLinks(
            dlResp.text,
            dlResp.finalUrl
          );
          if (dlExtracted.directLinks.length > 0) {
            return {
              ok: true,
              url: resolveCandidateUrl(
                dlExtracted.directLinks[0],
                dlResp.finalUrl
              ),
              allCandidates: dlExtracted.directLinks,
            };
          }

          for (const listUrl of dlExtracted.downloadListPages.slice(0, 3)) {
            const listResp = await fetchPage(listUrl);
            const listExtracted = extractNswpediaDownloadLinks(
              listResp.text,
              listResp.finalUrl
            );
            if (listExtracted.directLinks.length > 0) {
              return {
                ok: true,
                url: resolveCandidateUrl(
                  listExtracted.directLinks[0],
                  listResp.finalUrl
                ),
                allCandidates: listExtracted.directLinks,
              };
            }
            const listHosters = extractRomsHqDownloadLinks(
              listResp.text,
              listResp.finalUrl
            );
            if (listHosters.length > 0) {
              return {
                ok: true,
                url: listHosters[0],
                allCandidates: listHosters,
              };
            }
          }

          const dlHosters = extractRomsHqDownloadLinks(
            dlResp.text,
            dlResp.finalUrl
          );
          if (dlHosters.length > 0) {
            return { ok: true, url: dlHosters[0], allCandidates: dlHosters };
          }
        }
      }

      // 3. RomsHQ & general hoster/magnet/ROM extraction
      const candidates = extractRomsHqDownloadLinks(first.text, first.finalUrl);
      if (candidates.length > 0) {
        return {
          ok: true,
          url: candidates[0],
          allCandidates: candidates,
        };
      }

      if (isCaptchaOrChallengeResponse(first.status, first.text)) {
        return {
          ok: false,
          fallbackBrowser: true,
          reason: "captcha_or_challenge",
          url: trimmed,
        };
      }

      return {
        ok: false,
        fallbackBrowser: true,
        reason: "no_direct_link_found",
        url: trimmed,
      };
    } catch {
      return {
        ok: false,
        fallbackBrowser: true,
        reason: "network_or_timeout",
        url: trimmed,
      };
    }
  }
}
