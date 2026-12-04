import type { DownloadSource, NxCloudAvailableGame, NxCompatibleGame, SwitchGeneration } from "@types";
import { downloadSourcesSublevel, nxCloudStreamsSublevel } from "@main/level";
import { NxCloudScraperServiceLayer3 } from "./nx-scraper-layer-3";
import { FETCH_HEADERS } from "./nx-scraper-shared";

export class NxCloudScraperServiceLayer4 extends NxCloudScraperServiceLayer3 {
  public static async getStreamsForTitleId(
    titleId: string
  ): Promise<NxCloudAvailableGame[]> {
    try {
      const items = await nxCloudStreamsSublevel.get(titleId.toUpperCase());
      return items || [];
    } catch {
      return [];
    }
  }

  public static async resolveStreamsForSingleGame(
    titleId: string,
    title: string,
    generation: SwitchGeneration
  ): Promise<NxCloudAvailableGame[]> {
    const upperTid = titleId.toUpperCase();
    const cached = await this.getStreamsForTitleId(upperTid);

    const cleanQuery = title
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanQuery) return cached;

    const allSources = await downloadSourcesSublevel.values().all();
    const configuredSwitchSources = allSources.filter(
      (s) => s.sourceKind === "switch" && s.isEnabled !== false
    );

    const sourcesToQuery: DownloadSource[] = [...configuredSwitchSources];
    for (const def of this.defaultUnderTheHoodSources) {
      const defHost = new URL(def.url).hostname.replace(/^www\./, "");
      const hasHost = sourcesToQuery.some((s) =>
        s.url.toLowerCase().includes(defHost)
      );
      if (!hasHost) {
        sourcesToQuery.push(def);
      }
    }

    const searchTargets: Array<{ source: DownloadSource; searchUrl: string }> =
      [];
    const seenSearchUrls = new Set<string>();
    const pushSearch = (source: DownloadSource, searchUrl: string) => {
      if (seenSearchUrls.has(searchUrl)) return;
      seenSearchUrls.add(searchUrl);
      searchTargets.push({ source, searchUrl });
    };

    const q = encodeURIComponent(cleanQuery);
    for (const src of sourcesToQuery) {
      if (src.url.includes("{query}")) {
        pushSearch(src, src.url.replace(/\{query\}/g, q));
        continue;
      }
      pushSearch(src, src.url);
      try {
        const parsed = new URL(src.url);
        pushSearch(src, `${parsed.origin}/?s=${q}`);
        pushSearch(src, `${parsed.origin}/search?q=${q}`);
      } catch {
        // Ignore invalid URL
      }
    }

    const syntheticCompat: NxCompatibleGame = {
      id: upperTid,
      title,
      titleId: upperTid,
      generation,
      versionTested: "",
      sdk: "nxnative",
      engine: "",
      graphicsApi: "",
      readmeRelPath: "",
      githubUrl: "",
      macReq: "",
      iosReq: "",
      androidReq: "",
      androidGpuTier: "",
      storageReq: "",
      minRamGB: 8,
      minChipTier: "",
      isNew: false,
      addedTimestamp: 0,
      isMacSupported: true,
      isIosSupported: generation === "switch1",
      isIpadOsSupported: generation === "switch1",
      isAndroidSupported: false,
      coverUrl: null,
      genres: [],
      cloudSources: [],
    };
    const byTid = new Map([[upperTid, syntheticCompat]]);
    const byNorm = new Map([[this.normalizeTitle(title), syntheticCompat]]);

    const mergedStreams: NxCloudAvailableGame[] = [...cached];
    const seenUrls = new Set<string>(cached.map((c) => c.downloadURL));

    await Promise.all(
      searchTargets.map(async ({ source, searchUrl }) => {
        try {
          const resp = await fetch(searchUrl, {
            headers: FETCH_HEADERS,
            signal: AbortSignal.timeout(10000),
          });
          if (!resp.ok) return;
          const text = await resp.text();
          const localMatches: Record<string, NxCloudAvailableGame> = {};
          this.parsePayload(
            text,
            searchUrl,
            source,
            byTid,
            byNorm,
            localMatches
          );
          const item = localMatches[upperTid];
          if (item && !seenUrls.has(item.downloadURL)) {
            seenUrls.add(item.downloadURL);
            mergedStreams.push(item);
          }
        } catch {
          // Non-fatal single source failure
        }
      })
    );

    if (mergedStreams.length > 0 && /^[0-9A-F]{16}$/.test(upperTid)) {
      await nxCloudStreamsSublevel.put(upperTid, mergedStreams).catch(() => {});
    }

    return mergedStreams;
  }
}
