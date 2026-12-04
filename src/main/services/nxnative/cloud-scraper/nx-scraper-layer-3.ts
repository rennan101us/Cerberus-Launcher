import type { DownloadSource, NxCloudAvailableGame, NxCompatibleGame } from "@types";
import { DownloadSourceStatus } from "@shared";
import { downloadSourcesSublevel, nxCloudStreamsSublevel } from "@main/level";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxCompatibilityService } from "../nx-compatibility-service";
import { NxCloudScraperServiceLayer2 } from "./nx-scraper-layer-2";
import { FETCH_HEADERS } from "./nx-scraper-shared";

export class NxCloudScraperServiceLayer3 extends NxCloudScraperServiceLayer2 {
  public static async syncSingleSource(
    source: DownloadSource,
    compatibleGames?: NxCompatibleGame[]
  ): Promise<{
    updatedSource: DownloadSource;
    matches: Record<string, NxCloudAvailableGame>;
  }> {
    const games =
      compatibleGames ??
      (await NxCompatibilityService.getCompatibleGames(false)).games;
    const { byTid, byNorm } = this.buildCompatIndexes(games);

    const matches: Record<string, NxCloudAvailableGame> = {};
    let lastError: string | null = null;

    const urlStr = source.url.trim();
    AppLogHub.info(
      "sources",
      `Sincronizando fonte Switch: ${source.name} (${urlStr})`
    );

    try {
      if (urlStr.startsWith("magnet:")) {
        this.resolveDirectMagnet(urlStr, source, byTid, byNorm, matches);
      } else {
        const parsedUrl = new URL(urlStr);
        if (this.isMediaFireFolder(parsedUrl)) {
          const folderKey = this.extractMediaFireFolderKey(parsedUrl);
          if (folderKey) {
            await this.resolveMediaFireFolder(
              folderKey,
              source,
              byTid,
              byNorm,
              matches
            );
          }
        } else if (this.isGoogleDriveFile(parsedUrl)) {
          const fileId = this.extractGoogleDriveFileId(parsedUrl);
          if (fileId) {
            await this.resolveGoogleDriveFile(
              fileId,
              urlStr,
              source,
              byTid,
              byNorm,
              matches
            );
          }
        } else {
          const urlsToFetch = this.expandPortalUrls(parsedUrl);
          const batchSize = 6;
          for (let i = 0; i < urlsToFetch.length; i += batchSize) {
            const batch = urlsToFetch.slice(i, i + batchSize);
            await Promise.all(
              batch.map(async (targetUrl) => {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 12000);
                try {
                  const resp = await fetch(targetUrl, {
                    headers: FETCH_HEADERS,
                    signal: controller.signal,
                  });
                  clearTimeout(timer);
                  if (!resp.ok) {
                    if (Object.keys(matches).length === 0) {
                      lastError = `HTTP ${resp.status}`;
                    }
                    return;
                  }
                  const text = await resp.text();
                  this.parsePayload(
                    text,
                    targetUrl,
                    source,
                    byTid,
                    byNorm,
                    matches
                  );
                } catch (err) {
                  clearTimeout(timer);
                  if (Object.keys(matches).length === 0) {
                    lastError =
                      err instanceof Error ? err.message : String(err);
                  }
                }
              })
            );
          }
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }

    const matchedTitleIds = Object.keys(matches);
    const hasFreshMatches = matchedTitleIds.length > 0;
    const preservedTitleIds =
      !hasFreshMatches && source.matchedTitleIds?.length
        ? source.matchedTitleIds
        : matchedTitleIds;
    const preservedCount =
      !hasFreshMatches && (source.downloadCount ?? 0) > 0
        ? source.downloadCount
        : matchedTitleIds.length;

    const updatedSource: DownloadSource = {
      ...source,
      sourceKind: "switch",
      isEnabled: source.isEnabled ?? true,
      downloadCount: preservedCount,
      matchedTitleIds: preservedTitleIds,
      status:
        lastError && preservedCount === 0
          ? DownloadSourceStatus.Failed
          : DownloadSourceStatus.Matched,
      lastSyncAt: new Date().toISOString(),
      lastError: hasFreshMatches ? null : lastError,
    };

    AppLogHub.append(
      hasFreshMatches ? "success" : "warning",
      "sources",
      `Fonte Switch "${source.name}": ${matchedTitleIds.length} jogos compatíveis encontrados${lastError && !hasFreshMatches ? ` (${lastError})` : ""}.`
    );

    return { updatedSource, matches };
  }

  public static async syncAllSwitchSources(): Promise<{
    sources: DownloadSource[];
    totalMatches: number;
  }> {
    const { games } = await NxCompatibilityService.getCompatibleGames(false);
    const allSources = await downloadSourcesSublevel.values().all();
    const userSwitchSources = allSources.filter(
      (s) => s.sourceKind === "switch"
    );
    const userSourceIds = new Set(userSwitchSources.map((s) => s.id));

    // Include built-in under-the-hood sources (1:1 with NxNative_Launcher CloudScraperService)
    const sourcesToProcess: DownloadSource[] = [...userSwitchSources];
    for (const def of this.defaultUnderTheHoodSources) {
      const defHost = new URL(def.url).hostname.replace(/^www\./, "");
      const alreadyCovered = sourcesToProcess.some((s) => {
        try {
          const h = new URL(s.url).hostname.replace(/^www\./, "");
          if (defHost === "blueroms.ws") {
            return (
              h === "blueroms.ws" &&
              s.url.toLowerCase().includes(def.url.split("/").pop() || "")
            );
          }
          return h === defHost;
        } catch {
          return s.url === def.url;
        }
      });
      if (!alreadyCovered) {
        sourcesToProcess.push(def);
      }
    }

    const streamsByTid = new Map<string, NxCloudAvailableGame[]>();
    // Seed with existing cached streams so a transient network reset on one source doesn't wipe prior streams
    try {
      const disabledIds = new Set(
        userSwitchSources.filter((s) => s.isEnabled === false).map((s) => s.id)
      );
      for await (const [tid, items] of nxCloudStreamsSublevel.iterator()) {
        const activeItems = (items || []).filter(
          (item) => !disabledIds.has(item.sourceId)
        );
        if (activeItems.length > 0) {
          streamsByTid.set(tid.toUpperCase(), activeItems);
        }
      }
    } catch {
      // ignore if empty
    }

    const updatedSources: DownloadSource[] = [];

    for (const src of sourcesToProcess) {
      if (src.isEnabled === false) {
        if (userSourceIds.has(src.id)) {
          updatedSources.push(src);
        }
        continue;
      }
      const { updatedSource, matches } = await this.syncSingleSource(
        src,
        games
      );
      if (userSourceIds.has(src.id)) {
        await downloadSourcesSublevel.put(updatedSource.id, updatedSource);
        updatedSources.push(updatedSource);
      }

      for (const [tid, item] of Object.entries(matches)) {
        const key = tid.toUpperCase();
        const existing = streamsByTid.get(key) || [];
        const existingIdx = existing.findIndex(
          (x) =>
            x.downloadURL === item.downloadURL || x.sourceId === item.sourceId
        );
        if (existingIdx >= 0) {
          existing[existingIdx] = item;
        } else {
          existing.push(item);
        }
        streamsByTid.set(key, existing);
      }
    }

    for (const [tid, items] of streamsByTid.entries()) {
      await nxCloudStreamsSublevel.put(tid, items);
    }

    return {
      sources: updatedSources,
      totalMatches: streamsByTid.size,
    };
  }
}
