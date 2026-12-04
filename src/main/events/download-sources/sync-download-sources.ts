import { logger } from "@main/services";
import { registerEvent } from "../register-event";
import { downloadSourcesSublevel } from "@main/level";
import { syncDirectDownloadSource } from "@main/services/download-sources/direct-json-source-sync";
import { CloudflareChallengeError } from "@main/services/download-sources/source-session-service";
import { syncMasterManifestSource } from "@main/services/download-sources/master-manifest-service";
import {
  ExclusiveRepacksSourceService,
  isPcPortSource,
} from "@main/services/pc-port/pc-port-source-service";
import { NxCloudScraperService } from "@main/services/nxnative/nx-cloud-scraper-service";
import {
  isSkidrowCodexSource,
  SkidrowCodexSourceService,
} from "@main/services/home-feeds/community-source-service";
import {
  AnkerGamesSourceService,
  isAnkerGamesSource,
} from "@main/services/ankergames/ankergames-source-service";
import { DownloadSourceStatus } from "@shared";

const syncDownloadSources = async (_event: Electron.IpcMainInvokeEvent) => {
  const downloadSources = await downloadSourcesSublevel.values().all();

  const skidrowSources = downloadSources.filter((s) => isSkidrowCodexSource(s));
  const ankerSources = downloadSources.filter((s) => isAnkerGamesSource(s));
  const pcPortSources = downloadSources.filter(
    (s) => s.sourceKind !== "master" && isPcPortSource(s)
  );
  const masterSources = downloadSources.filter(
    (s) => s.sourceKind === "master"
  );
  const hydraSources = downloadSources.filter(
    (s) =>
      s.sourceKind !== "switch" &&
      s.sourceKind !== "pc-port" &&
      s.sourceKind !== "master" &&
      !isPcPortSource(s) &&
      !isSkidrowCodexSource(s) &&
      !isAnkerGamesSource(s) &&
      !s.id.startsWith("hydra_")
  );
  const hasSwitchSources = downloadSources.some(
    (s) => s.sourceKind === "switch"
  );

  for (const skidrowSource of skidrowSources) {
    await SkidrowCodexSourceService.syncSource(skidrowSource);
  }

  for (const ankerSource of ankerSources) {
    await AnkerGamesSourceService.syncSource(ankerSource);
  }

  for (const pcPortSource of pcPortSources) {
    await ExclusiveRepacksSourceService.syncSource(pcPortSource);
  }

  if (hydraSources.length > 0) {
    for (const source of hydraSources) {
      if (!source.url) continue;
      try {
        const updated = await syncDirectDownloadSource(source);
        await downloadSourcesSublevel.put(updated.id, updated);
      } catch (err) {
        const isCf = err instanceof CloudflareChallengeError;
        await downloadSourcesSublevel.put(source.id, {
          ...source,
          status:
            isCf || (source.status as string) !== "matched"
              ? DownloadSourceStatus.Failed
              : ("MATCHED" as typeof source.status),
          needsVerification: isCf,
          lastError: err instanceof Error ? err.message : String(err),
          lastSyncAt: new Date().toISOString(),
        });
        logger.warn(
          `[syncDownloadSources] Failed to sync source "${source.name}" (${source.url}):`,
          err
        );
      }
    }
  }

  if (masterSources.length > 0) {
    const latestSources = await downloadSourcesSublevel.values().all();
    for (const masterSource of masterSources) {
      if (!masterSource.url) continue;
      try {
        const updated = await syncMasterManifestSource(
          masterSource,
          latestSources
        );
        await downloadSourcesSublevel.put(updated.id, updated);
      } catch (err) {
        logger.warn(
          `[syncDownloadSources] Failed to sync master manifest "${masterSource.name}" (${masterSource.url}):`,
          err
        );
      }
    }
  }

  if (hasSwitchSources) {
    await NxCloudScraperService.syncAllSwitchSources();
  }
};

registerEvent("syncDownloadSources", syncDownloadSources);
