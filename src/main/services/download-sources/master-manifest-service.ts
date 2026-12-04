import type { DownloadSource } from "@types";
import { ExclusiveRepacksSourceService } from "@main/services/pc-port/pc-port-source-service";
import { SkidrowCodexSourceService } from "@main/services/home-feeds/community-source-service";
import { AnkerGamesSourceService } from "@main/services/ankergames/ankergames-source-service";
import {
  syncMasterManifestWithDeps,
  type SyncMasterDeps,
} from "./master-manifest-helpers.js";

export {
  MASTER_MANIFEST_SCHEMA,
  canonicalizeSourceUrl,
  hasActivePcPortSource,
  isMasterManifestPayload,
  resolveEffectiveHydraSources,
  type MasterSourceManifest,
  type SyncMasterDeps,
} from "./master-manifest-helpers.js";

export async function syncMasterManifestSource(
  masterSource: DownloadSource,
  allExistingSources: DownloadSource[],
  deps?: SyncMasterDeps
): Promise<DownloadSource> {
  return syncMasterManifestWithDeps(masterSource, allExistingSources, {
    fetchImpl: deps?.fetchImpl,
    syncPcPort:
      deps?.syncPcPort ??
      ExclusiveRepacksSourceService.syncSource.bind(
        ExclusiveRepacksSourceService
      ),
    syncSkidrow:
      deps?.syncSkidrow ??
      SkidrowCodexSourceService.syncSource.bind(SkidrowCodexSourceService),
    syncAnker:
      deps?.syncAnker ??
      AnkerGamesSourceService.syncSource.bind(AnkerGamesSourceService),
  });
}
