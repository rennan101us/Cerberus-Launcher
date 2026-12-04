import type { NxCompatibleGame } from "@types";
import { nxCloudStreamsSublevel } from "@main/level";
import { NxArtworkService } from "../nx-artwork-service";
import { NxCompatibilityServiceLayer3 } from "./nx-compat-layer-3";
import type { AndroidCompatEntry, ArtworkEntry } from "./nx-compat-shared";

export class NxCompatibilityServiceLayer4 extends NxCompatibilityServiceLayer3 {
  protected static mergeAndroidEntries(
    baseGames: NxCompatibleGame[],
    androidEntries: AndroidCompatEntry[],
    nx2aPath: string,
    artworkDb: Record<string, ArtworkEntry>
  ): NxCompatibleGame[] {
    const merged = baseGames.map((g) => ({ ...g }));
    if (androidEntries.length === 0) return merged;

    const nx2aTidMap = this.loadLocalNx2AndroidTitleIdMap(nx2aPath);
    const tidToIdx = new Map<string, number>();
    const normToIdx = new Map<string, number>();

    merged.forEach((item, idx) => {
      tidToIdx.set(item.titleId.toUpperCase(), idx);
      const lower = item.title.toLowerCase();
      const isRegional =
        lower.includes("asian release") ||
        lower.includes("japanese release") ||
        lower.includes("chinese release");
      if (!isRegional) {
        const n = this.strictAlphaNum(item.title);
        if (n && !normToIdx.has(n)) normToIdx.set(n, idx);
      }
    });

    for (const entry of androidEntries) {
      const lower = entry.title.toLowerCase();
      const isRegional =
        lower.includes("chinese release") ||
        lower.includes("asian release") ||
        lower.includes("japanese release");
      const cleanTitle = this.stripRegionalSuffix(entry.title);
      const strictNorm = this.strictAlphaNum(cleanTitle);

      let matchedIdx: number | undefined;
      if (!isRegional) {
        matchedIdx = normToIdx.get(strictNorm);
      }

      let resolvedTid: string | undefined = nx2aTidMap[strictNorm];
      if (!resolvedTid && cleanTitle.includes(":")) {
        const prefix = this.strictAlphaNum(cleanTitle.split(":")[0]);
        if (prefix.length >= 5) resolvedTid = nx2aTidMap[prefix];
      }
      if (matchedIdx === undefined && resolvedTid) {
        matchedIdx = tidToIdx.get(resolvedTid.toUpperCase());
      }

      if (matchedIdx !== undefined) {
        merged[matchedIdx].isAndroidSupported = true;
        merged[matchedIdx].androidGpuTier = entry.gpuTier;
        merged[matchedIdx].androidReq = entry.androidReq;
      } else {
        const finalTid = (
          resolvedTid || `NX2A-${strictNorm.toUpperCase()}`
        ).toUpperCase();
        const existingIdx = tidToIdx.get(finalTid);
        if (existingIdx !== undefined) {
          merged[existingIdx].isAndroidSupported = true;
          merged[existingIdx].androidGpuTier = entry.gpuTier;
          merged[existingIdx].androidReq = entry.androidReq;
        } else {
          const { art, coverUrl } = this.resolveArtworkCoverFromMap(
            finalTid,
            artworkDb
          );
          tidToIdx.set(finalTid, merged.length);
          merged.push({
            id: finalTid,
            title: entry.title,
            titleId: finalTid,
            generation: finalTid.startsWith("0400") ? "switch2" : "switch1",
            versionTested: entry.versionSummary,
            sdk: "nx2android",
            engine: "NVN / Vulkan",
            graphicsApi: "Vulkan",
            readmeRelPath: "https://github.com/shirai91/nx2android#games",
            githubUrl: "https://github.com/shirai91/nx2android#games",
            macReq: "",
            iosReq: "",
            androidReq: entry.androidReq,
            androidGpuTier: entry.gpuTier,
            storageReq: "HD: ~6 GB",
            minRamGB: 8,
            minChipTier: "A17 Pro",
            isNew: false,
            addedTimestamp: 0,
            isMacSupported: false,
            isIosSupported: false,
            isIpadOsSupported: false,
            isAndroidSupported: true,
            coverUrl,
            genres: Array.isArray(art?.category) ? art.category : [],
            cloudSources: [],
          });
        }
      }
    }

    merged.sort((a, b) => a.title.localeCompare(b.title));
    return merged;
  }

  protected static async enrichWithCloudSources(
    games: NxCompatibleGame[]
  ): Promise<NxCompatibleGame[]> {
    const [artworkDb, batchCovers] = await Promise.all([
      this.loadArtworkDatabase(),
      NxArtworkService.resolveCoversForBatch(
        games.map((g) => ({ titleId: g.titleId, title: g.title }))
      ),
    ]);
    const sourcesByTid = new Map<string, Set<string>>();
    try {
      for await (const [tid, streams] of nxCloudStreamsSublevel.iterator()) {
        const set = new Set<string>();
        for (const s of streams) {
          if (s.sourceName) set.add(s.sourceName);
        }
        sourcesByTid.set(tid.toUpperCase(), set);
      }
    } catch {
      // ignore if empty
    }

    const enriched = games.map((g) => {
      const upperTid = g.titleId.toUpperCase();
      const set = sourcesByTid.get(upperTid);
      const batchCover = batchCovers.get(upperTid) ?? null;
      let coverUrl =
        g.generation === "switch2"
          ? (batchCover ?? g.coverUrl)
          : (g.coverUrl ?? batchCover);
      if (!coverUrl) {
        coverUrl = this.resolveArtworkCoverFromMap(
          g.titleId,
          artworkDb
        ).coverUrl;
      }
      return {
        ...g,
        coverUrl,
        cloudSources: set ? Array.from(set) : [],
      };
    });

    const missingSwitch2 = enriched
      .filter((g) => g.generation === "switch2" && !g.coverUrl)
      .map((g) => ({ titleId: g.titleId, title: g.title }));
    const missingSwitch1 = enriched
      .filter((g) => g.generation !== "switch2" && !g.coverUrl)
      .slice(0, 40)
      .map((g) => ({ titleId: g.titleId, title: g.title }));
    const missingCovers = [...missingSwitch2, ...missingSwitch1];
    if (missingCovers.length > 0) {
      void NxArtworkService.ensureCoversForGames(missingCovers, 4).catch(
        () => {}
      );
    }

    return enriched;
  }
}
