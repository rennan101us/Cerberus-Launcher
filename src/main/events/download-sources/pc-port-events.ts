import { registerEvent } from "../register-event";
import { downloadSourcesSublevel } from "@main/level";
import {
  ExclusiveRepacksSourceService,
  isPcPortSource,
} from "@main/services/pc-port/pc-port-source-service";
import { SourceSessionService } from "@main/services/download-sources/source-session-service";
import { syncDirectDownloadSource } from "@main/services/download-sources/direct-json-source-sync";
import {
  canonicalizeSourceUrl,
  syncMasterManifestSource,
} from "@main/services/download-sources/master-manifest-service";
import { DownloadSourceStatus } from "@shared";

registerEvent("getPcPortCatalogue", async () => {
  return ExclusiveRepacksSourceService.getActiveCatalogueItems();
});

registerEvent("syncPcPortCatalogue", async () => {
  const sources = await downloadSourcesSublevel.values().all();
  for (const src of sources) {
    if (src.isEnabled === false) continue;
    if (isPcPortSource(src)) {
      await ExclusiveRepacksSourceService.syncSource(src);
    } else if (
      src.sourceKind === "master" &&
      src.childSources?.some((child) => child.kind === "pc-port")
    ) {
      const updated = await syncMasterManifestSource(src, sources);
      await downloadSourcesSublevel.put(updated.id, updated);
    }
  }
  return ExclusiveRepacksSourceService.getActiveCatalogueItems();
});

registerEvent(
  "getPcPortRepacksForGame",
  async (
    _event: Electron.IpcMainInvokeEvent,
    gameTitle: string,
    objectId?: string
  ) => {
    if (!gameTitle?.trim() && !objectId?.trim()) return [];
    return ExclusiveRepacksSourceService.getRepacksForGame(
      gameTitle || "",
      objectId
    );
  }
);

registerEvent(
  "verifyDownloadSourceAccess",
  async (_event: Electron.IpcMainInvokeEvent, targetUrl: string) => {
    if (!targetUrl?.trim()) return { verified: false };
    await SourceSessionService.openVerificationWindow(targetUrl.trim());

    const canonicalTarget = canonicalizeSourceUrl(targetUrl);
    const sources = await downloadSourcesSublevel.values().all();

    for (const src of sources) {
      if (canonicalizeSourceUrl(src.url) === canonicalTarget) {
        if (isPcPortSource(src)) {
          await ExclusiveRepacksSourceService.syncSource(src);
        } else if (src.sourceKind === "master") {
          const updated = await syncMasterManifestSource(src, sources);
          await downloadSourcesSublevel.put(updated.id, updated);
        } else {
          try {
            const updated = await syncDirectDownloadSource(src);
            await downloadSourcesSublevel.put(updated.id, updated);
          } catch (err) {
            await downloadSourcesSublevel.put(src.id, {
              ...src,
              status: DownloadSourceStatus.Failed,
              lastError: err instanceof Error ? err.message : String(err),
            });
          }
        }
      } else if (
        src.sourceKind === "master" &&
        src.childSources?.some((c) => c.canonicalUrl === canonicalTarget)
      ) {
        const updated = await syncMasterManifestSource(src, sources);
        await downloadSourcesSublevel.put(updated.id, updated);
      }
    }

    return { verified: true };
  }
);
