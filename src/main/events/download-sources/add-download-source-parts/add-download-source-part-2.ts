import crypto from "node:crypto";
import { registerEvent } from "../../register-event";
import {
  buildDirectDownloadSource,
  createDeterministicSourceId,
} from "@main/services/download-sources/direct-json-source-sync";
import {
  CloudflareChallengeError,
  SourceSessionService,
} from "@main/services/download-sources/source-session-service";
import {
  canonicalizeSourceUrl,
  isMasterManifestPayload,
  syncMasterManifestSource,
} from "@main/services/download-sources/master-manifest-service";
import {
  ExclusiveRepacksSourceService,
  isPcPortSourceDescriptor,
} from "@main/services/pc-port/pc-port-source-service";
import {
  EXCLUSIVE_REPACKS_DEFAULT_INDEX_URL,
  isExclusiveRepacksUrl,
} from "@main/services/pc-port/pc-port-parser";
import { downloadSourcesSublevel } from "@main/level";
import type { DownloadSource } from "@types";
import { DownloadSourceStatus } from "@shared";
import { logger } from "@main/services";
import { NxCloudScraperService } from "@main/services/nxnative/nx-cloud-scraper-service";
import { isWindowsTorrentSourceUrl } from "@main/services/nxnative/nx-core-parsers";
import {
  isSkidrowCodexUrl,
  SkidrowCodexSourceService,
} from "@main/services/home-feeds/community-source-service";
import {
  AnkerGamesSourceService,
  isAnkerGamesUrl,
} from "@main/services/ankergames/ankergames-source-service";
import { addSwitchDownloadSource } from "./add-download-source-part-1";

export const addDownloadSource = async (
  _event: Electron.IpcMainInvokeEvent,
  rawUrl: string,
  options?: { name?: string; kind?: "auto" | "hydra" | "switch" | "pc-port" }
) => {
  const url = rawUrl.trim();
  const kind = options?.kind ?? "auto";

  try {
    const existingSources = await downloadSourcesSublevel.values().all();
    const canonicalNewUrl = canonicalizeSourceUrl(url);
    const urlExists = existingSources.some(
      (source) => canonicalizeSourceUrl(source.url) === canonicalNewUrl
    );

    if (urlExists) {
      throw new Error("Download source with this URL already exists");
    }

    if (kind === "pc-port") {
      const draft: DownloadSource = {
        id: createDeterministicSourceId(url),
        name: options?.name?.trim() || "PC-Port Source",
        url,
        sourceUrl: url || EXCLUSIVE_REPACKS_DEFAULT_INDEX_URL,
        status: DownloadSourceStatus.PendingMatching,
        downloadCount: 0,
        fingerprint: "pc-port:exclusive-repacks",
        createdAt: new Date().toISOString(),
        sourceKind: "pc-port",
        adapter: "exclusive-repacks",
        isEnabled: true,
      };
      await downloadSourcesSublevel.put(draft.id, draft);
      const { updatedSource } =
        await ExclusiveRepacksSourceService.syncSource(draft);
      return updatedSource;
    }

    if (isWindowsTorrentSourceUrl(url) || isAnkerGamesUrl(url)) {
      let derivedName = options?.name?.trim() || "";
      if (!derivedName) {
        try {
          derivedName = new URL(url).hostname.replace(/^www\./, "");
        } catch {
          derivedName = "Windows Torrent";
        }
      }
      const saved: DownloadSource = {
        id: `hydra_${crypto.randomUUID()}`,
        name: derivedName,
        url,
        status: DownloadSourceStatus.PendingMatching,
        downloadCount: 0,
        fingerprint: `hydra:${derivedName.toLowerCase()}`,
        createdAt: new Date().toISOString(),
        sourceKind: "hydra",
        isEnabled: true,
      };
      await downloadSourcesSublevel.put(saved.id, saved);
      if (isSkidrowCodexUrl(url)) {
        return await SkidrowCodexSourceService.syncSource(saved);
      }
      if (isAnkerGamesUrl(url)) {
        return await AnkerGamesSourceService.syncSource(saved);
      }
      return saved;
    }

    if (
      kind === "switch" ||
      (kind === "auto" && NxCloudScraperService.isLikelySwitchSourceUrl(url))
    ) {
      return await addSwitchDownloadSource(url, options?.name);
    }

    try {
      const { text } = await SourceSessionService.fetchTextWithSessionFallback(
        url,
        { timeoutMs: 60_000 }
      );
      let parsedJson: unknown = null;
      try {
        parsedJson = JSON.parse(text);
      } catch {
        parsedJson = null;
      }

      if (isMasterManifestPayload(parsedJson)) {
        const draft: DownloadSource = {
          id: createDeterministicSourceId(url),
          name:
            options?.name?.trim() ||
            parsedJson.name?.trim() ||
            "Cerberus Master Sources",
          url,
          status: DownloadSourceStatus.PendingMatching,
          downloadCount: 0,
          fingerprint: "master:cerberus-sources",
          createdAt: new Date().toISOString(),
          sourceKind: "master",
          isEnabled: true,
        };
        await downloadSourcesSublevel.put(draft.id, draft);
        const updated = await syncMasterManifestSource(draft, existingSources);
        await downloadSourcesSublevel.put(updated.id, updated);
        return updated;
      }

      if (isPcPortSourceDescriptor(parsedJson) || isExclusiveRepacksUrl(url)) {
        const descriptor = isPcPortSourceDescriptor(parsedJson)
          ? parsedJson
          : undefined;
        const draft: DownloadSource = {
          id: createDeterministicSourceId(url),
          name:
            options?.name?.trim() ||
            descriptor?.name?.trim() ||
            "Exclusive Repacks (PC-Port)",
          url,
          sourceUrl:
            descriptor?.sourceUrl || EXCLUSIVE_REPACKS_DEFAULT_INDEX_URL,
          status: DownloadSourceStatus.PendingMatching,
          downloadCount: 0,
          fingerprint: "pc-port:exclusive-repacks",
          createdAt: new Date().toISOString(),
          sourceKind: "pc-port",
          adapter: "exclusive-repacks",
          isEnabled: true,
        };
        await downloadSourcesSublevel.put(draft.id, draft);
        const { updatedSource } =
          await ExclusiveRepacksSourceService.syncSource(draft, { descriptor });
        return updatedSource;
      }

      const saved = await buildDirectDownloadSource(url, {
        name: options?.name,
      });
      await downloadSourcesSublevel.put(saved.id, saved);
      if (isSkidrowCodexUrl(url)) {
        return await SkidrowCodexSourceService.syncSource(saved);
      }
      return saved;
    } catch (directErr) {
      if (directErr instanceof CloudflareChallengeError) {
        let derivedName = options?.name?.trim() || "";
        if (!derivedName) {
          try {
            const parsedUrl = new URL(url);
            const seg = parsedUrl.pathname.split("/").filter(Boolean).pop();
            derivedName = seg
              ? decodeURIComponent(seg).replace(/\.json$/i, "")
              : parsedUrl.hostname;
          } catch {
            derivedName = "Fonte Hydra";
          }
        }
        const pendingSource: DownloadSource = {
          id: createDeterministicSourceId(url),
          name: derivedName,
          url,
          status: DownloadSourceStatus.Failed,
          downloadCount: 0,
          isRemote: true,
          sourceKind: "hydra",
          isEnabled: true,
          needsVerification: true,
          lastError: directErr.message,
          lastSyncAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        };
        await downloadSourcesSublevel.put(pendingSource.id, pendingSource);
        return pendingSource;
      }

      if (
        kind === "auto" &&
        !isWindowsTorrentSourceUrl(url) &&
        !url.toLowerCase().endsWith(".json")
      ) {
        // Fallback: treat as a Switch HTML/Cloud/JSON source locally only if NOT a Windows torrent or .json feed
        return await addSwitchDownloadSource(url, options?.name);
      }
      throw directErr;
    }
  } catch (error) {
    logger.error("Failed to add download source:", error);
    throw error;
  }
};

export const toggleDownloadSourceEnabled = async (
  _event: Electron.IpcMainInvokeEvent,
  downloadSourceId: string,
  enabled: boolean
) => {
  const source = await downloadSourcesSublevel.get(downloadSourceId);
  if (!source) return null;
  const updated: DownloadSource = { ...source, isEnabled: enabled };
  await downloadSourcesSublevel.put(downloadSourceId, updated);
  if (updated.sourceKind === "switch") {
    await NxCloudScraperService.syncAllSwitchSources();
  }
  return updated;
};

registerEvent("addDownloadSource", addDownloadSource);

registerEvent("toggleDownloadSourceEnabled", toggleDownloadSourceEnabled);
