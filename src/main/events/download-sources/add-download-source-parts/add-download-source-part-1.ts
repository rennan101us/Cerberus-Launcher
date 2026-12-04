import crypto from "node:crypto";
import { downloadSourcesSublevel } from "@main/level";
import type { DownloadSource } from "@types";
import { DownloadSourceStatus } from "@shared";
import { logger } from "@main/services";
import { NxCloudScraperService } from "@main/services/nxnative/nx-cloud-scraper-service";
import { isWindowsTorrentSourceUrl } from "@main/services/nxnative/nx-core-parsers";
import {
  isSkidrowCodexSource,
  SkidrowCodexSourceService,
} from "@main/services/home-feeds/community-source-service";
import {
  AnkerGamesSourceService,
  isAnkerGamesSource,
} from "@main/services/ankergames/ankergames-source-service";

export const migrateMisclassifiedSources = async (): Promise<void> => {
  try {
    const existing = await downloadSourcesSublevel.values().all();
    for (const src of existing) {
      if (
        src.sourceKind === "switch" &&
        (src.url?.toLowerCase().includes("skidrowcodex") ||
          src.name?.toLowerCase().includes("skidrow") ||
          isWindowsTorrentSourceUrl(src.url || ""))
      ) {
        logger.info(
          `[Migrate] Converting misclassified Switch source to Hydra/Windows: ${src.url}`
        );
        const updated: DownloadSource = {
          ...src,
          sourceKind: "hydra",
          fingerprint: `hydra:${(src.name || "windows-torrent").toLowerCase()}`,
        };
        await downloadSourcesSublevel.put(src.id, updated);
        if (isSkidrowCodexSource(updated)) {
          void SkidrowCodexSourceService.syncSource(updated);
        }
      } else if (
        isSkidrowCodexSource(src) &&
        (src.status === DownloadSourceStatus.PendingMatching ||
          src.status === DownloadSourceStatus.Matching ||
          src.downloadCount === 0)
      ) {
        void SkidrowCodexSourceService.syncSource(src);
      } else if (
        isAnkerGamesSource(src) &&
        (src.status === DownloadSourceStatus.PendingMatching ||
          src.status === DownloadSourceStatus.Matching)
      ) {
        void AnkerGamesSourceService.syncSource(src);
      }
    }
  } catch (err) {
    logger.warn(
      "[Migrate] Failed to check misclassified download sources",
      err
    );
  }
};

void migrateMisclassifiedSources();

export const addSwitchDownloadSource = async (
  url: string,
  customName?: string
): Promise<DownloadSource> => {
  let derivedName = customName?.trim() || "";
  if (!derivedName) {
    if (url.startsWith("magnet:")) {
      derivedName = "Magnet Switch";
    } else {
      try {
        derivedName = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        derivedName = "Fonte Switch";
      }
    }
  }

  const draft: DownloadSource = {
    id: `switch_${crypto.randomUUID()}`,
    name: derivedName,
    url,
    status: DownloadSourceStatus.PendingMatching,
    downloadCount: 0,
    fingerprint: `switch:${derivedName.toLowerCase()}`,
    createdAt: new Date().toISOString(),
    sourceKind: "switch",
    isEnabled: true,
  };

  await downloadSourcesSublevel.put(draft.id, draft);
  const { updatedSource } = await NxCloudScraperService.syncSingleSource(draft);
  await downloadSourcesSublevel.put(updatedSource.id, updatedSource);
  await NxCloudScraperService.syncAllSwitchSources();
  return updatedSource;
};
