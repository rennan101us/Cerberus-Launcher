import type {
  MacCompatibilityChipsetSummary,
  MacCompatibilityComment,
  MacCompatibilityRating,
} from "@types";
import { logger } from "../../logger";
import { CrossOverCompatibilityServiceLayer1 } from "./crossover-compat-layer-1";
import {
  normalizeTitle,
  fetchTextWithTimeout,
  fetchJsonWithTimeout,
  parseRatingLabel,
  extractRscStream,
  parseRscLines,
  resolveRscTextValue,
} from "./crossover-compat-shared";
import type { MacGamingDbSearchItem } from "./crossover-compat-shared";

export class CrossOverCompatibilityServiceLayer2 extends CrossOverCompatibilityServiceLayer1 {
  protected static async fetchMacGamingDbData(
    gameTitle: string,
    steamAppId?: string | null
  ): Promise<{
    found: boolean;
    url: string;
    rating: MacCompatibilityRating;
    summaryText: string | null;
    medianFps: number | null;
    crossoverReportCount: number;
    totalReportCount: number;
    latestCrossoverVersion: string | null;
    chipsets: MacCompatibilityChipsetSummary[];
    comments: MacCompatibilityComment[];
  }> {
    const searchUrl = `https://macgamingdb.app/?playMethod=CROSSOVER&search=${encodeURIComponent(gameTitle)}`;
    const fallback = {
      found: false,
      url: searchUrl,
      rating: "UNKNOWN" as MacCompatibilityRating,
      summaryText: null,
      medianFps: null,
      crossoverReportCount: 0,
      totalReportCount: 0,
      latestCrossoverVersion: null,
      chipsets: [] as MacCompatibilityChipsetSummary[],
      comments: [] as MacCompatibilityComment[],
    };

    try {
      const inputPayload = JSON.stringify({
        "0": { json: { query: gameTitle } },
      });
      const trpcUrl = `https://macgamingdb.app/api/trpc/game.search?batch=1&input=${encodeURIComponent(inputPayload)}`;
      const searchRes =
        await fetchJsonWithTimeout<
          Array<{ result?: { data?: { json?: MacGamingDbSearchItem[] } } }>
        >(trpcUrl);

      const items = searchRes?.[0]?.result?.data?.json ?? [];
      if (!items.length) return fallback;

      const normalizedTarget = normalizeTitle(gameTitle);
      const matched =
        (steamAppId
          ? items.find(
              (item) =>
                item.source === "steam" && item.ref === String(steamAppId)
            )
          : undefined) ??
        items.find((item) => normalizeTitle(item.name) === normalizedTarget) ??
        items.find(
          (item) =>
            normalizeTitle(item.name).includes(normalizedTarget) ||
            normalizedTarget.includes(normalizeTitle(item.name))
        );

      if (!matched?.slug) return fallback;

      const gameUrl = `https://macgamingdb.app/games/${matched.slug}`;
      const html = await fetchTextWithTimeout(gameUrl);
      if (!html) {
        return {
          ...fallback,
          found: true,
          url: gameUrl,
        };
      }

      const rsc = extractRscStream(html);
      const lineMap = parseRscLines(rsc);

      // Parse overall CrossOver median FPS & summary text
      let summaryText: string | null = null;
      let medianFps: number | null = null;
      let crossoverReportCount = 0;
      let totalReportCount = 0;
      let rating: MacCompatibilityRating = "UNKNOWN";

      const crossoverSummaryMatch = rsc.match(
        /(\w+(?:\s+\w+)?)\s+through\s+CrossOver\s+at\s+a\s+median\s+(\d+)\s*fps\s*\((\d+)\s+reports?\)/i
      );
      if (crossoverSummaryMatch) {
        const qualityWord = crossoverSummaryMatch[1];
        medianFps = Number(crossoverSummaryMatch[2]);
        crossoverReportCount = Number(crossoverSummaryMatch[3]);
        rating = parseRatingLabel(qualityWord);
        summaryText = `BloodWine: roda ${qualityWord.toLowerCase()} com mediana de ${medianFps} FPS (${crossoverReportCount} relatos no Apple Silicon).`;
      }

      const totalReportsMatch = rsc.match(/"(\d+)\s+reports?"/i);
      if (totalReportsMatch) {
        totalReportCount = Number(totalReportsMatch[1]);
      }

      // Extract CrossOver specific report cards from RSC lines
      const comments: MacCompatibilityComment[] = [];
      const chipsetCounts = new Map<
        string,
        { reports: number; fpsSamples: number[] }
      >();
      let latestCrossoverVersion: string | null = null;

      for (const [, lineVal] of lineMap.entries()) {
        if (
          !lineVal.includes('"data-slot":"card"') ||
          !lineVal.includes('"CrossOver"')
        ) {
          continue;
        }

        const versionMatch = lineVal.match(/"children":\["v","([^"]+)"\]/);
        const crossoverVersion = versionMatch ? `v${versionMatch[1]}` : null;
        if (crossoverVersion && !latestCrossoverVersion) {
          latestCrossoverVersion = crossoverVersion;
        }

        // Resolve chipset from referenced picture chunk ($xx)
        let chipset: string | null = null;
        const picRefs = [...lineVal.matchAll(/"children":"\$(\w+)"/g)].map(
          (m) => m[1]
        );
        for (const ref of picRefs) {
          const refLine = lineMap.get(ref);
          if (refLine && refLine.includes("/images/chipsets/")) {
            const altMatch = refLine.match(/"alt":"([^"]+)"/);
            if (altMatch) {
              chipset = altMatch[1];
              break;
            }
          }
        }

        // Extract FPS from card badges or text
        const fpsMatch =
          lineVal.match(/"children":\["?(\d+)\s*FPS"?\]/i) ??
          lineVal.match(/(\d+)\s*FPS/i);
        const fpsNum = fpsMatch ? Number(fpsMatch[1]) : null;

        // Extract performance rating badge text
        const ratingBadgeMatch = lineVal.match(
          /"children":"(Perfect|Very Good|Good|Playable|Unplayable|Runs Great|Excellent)"/i
        );
        const cardRating = ratingBadgeMatch
          ? parseRatingLabel(ratingBadgeMatch[1])
          : rating;

        // Extract graphics backend mention
        let graphicsBackend: string | null = null;
        if (/D3DMetal/i.test(lineVal)) graphicsBackend = "D3DMetal";
        else if (/DXMT/i.test(lineVal)) graphicsBackend = "DXMT";
        else if (/DXVK/i.test(lineVal)) graphicsBackend = "DXVK";

        // Resolve linked Review Note block ($Lxx)
        let noteText = "";
        const lazyRefs = [...lineVal.matchAll(/"\$L(\w+)"/g)].map((m) => m[1]);
        for (const ref of lazyRefs) {
          const refLine = lineMap.get(ref);
          if (!refLine) continue;
          const notesMatch =
            refLine.match(/"notes":"((?:\\.|[^"\\])*)"/) ??
            refLine.match(/"review":"((?:\\.|[^"\\])*)"/) ??
            refLine.match(/"comment":"((?:\\.|[^"\\])*)"/);
          if (notesMatch) {
            try {
              const decoded = JSON.parse(`"${notesMatch[1]}"`) as string;
              noteText = resolveRscTextValue(decoded, lineMap).trim();
            } catch {
              noteText = notesMatch[1].trim();
            }
            if (noteText) break;
          }
        }

        // Track chipset counts
        if (chipset) {
          const existing = chipsetCounts.get(chipset) ?? {
            reports: 0,
            fpsSamples: [],
          };
          existing.reports += 1;
          if (fpsNum) existing.fpsSamples.push(fpsNum);
          chipsetCounts.set(chipset, existing);
        }

        // Only add genuine comments written by users - never synthetic boilerplate
        const cleanNote = noteText.trim();
        if (cleanNote.length > 0) {
          const idMatch =
            lineVal.match(/"reviewId":"([^"]+)"/) ??
            lineVal.match(/^\["\$","div","([^",]+)/);
          const commentId =
            idMatch?.[1] ??
            `mgdb-${comments.length}-${crossoverVersion ?? "cx"}`;

          comments.push({
            id: commentId,
            source: "macgamingdb",
            chipset,
            crossoverVersion,
            rating: cardRating !== "UNKNOWN" ? cardRating : null,
            fps: fpsNum ? `${fpsNum} FPS` : null,
            graphicsBackend,
            text: cleanNote,
            url: gameUrl,
          });
        }
      }

      if (crossoverReportCount === 0 && comments.length > 0) {
        crossoverReportCount = comments.length;
      }

      if (rating === "UNKNOWN" && comments.length > 0) {
        const firstRated = comments.find((c) => c.rating);
        if (firstRated?.rating) {
          rating = parseRatingLabel(String(firstRated.rating));
        } else if (medianFps && medianFps >= 55) {
          rating = "VERY_GOOD";
        } else if (medianFps && medianFps >= 30) {
          rating = "PLAYABLE";
        }
      }

      const chipsets: MacCompatibilityChipsetSummary[] = Array.from(
        chipsetCounts.entries()
      )
        .map(([chipset, info]) => {
          const sortedFps = [...info.fpsSamples].sort((a, b) => a - b);
          const med = sortedFps.length
            ? sortedFps[Math.floor(sortedFps.length / 2)]
            : null;
          return {
            chipset,
            reports: info.reports,
            medianFps: med,
          };
        })
        .sort((a, b) => b.reports - a.reports)
        .slice(0, 6);

      return {
        found: true,
        url: gameUrl,
        rating,
        summaryText,
        medianFps,
        crossoverReportCount,
        totalReportCount: Math.max(totalReportCount, crossoverReportCount),
        latestCrossoverVersion,
        chipsets,
        comments: comments.slice(0, 15),
      };
    } catch (error) {
      logger.warn(
        `[CrossOverCompatibility] MacGamingDB lookup failed for '${gameTitle}'`,
        error
      );
      return fallback;
    }
  }
}
