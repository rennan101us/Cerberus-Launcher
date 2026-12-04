import type { DownloadSource, MasterManifestChildStatus } from "@types";
import { CloudflareChallengeError, SourceSessionService } from "../source-session-service.js";
import { createDeterministicSourceId, fetchDirectJsonSource } from "../direct-json-source-sync.js";
import { isMasterManifestPayload, canonicalizeSourceUrl, inferChildKind } from "./manifest-helpers-part-1.js";
import type { SyncMasterDeps } from "./manifest-helpers-part-1";

export async function syncMasterManifestWithDeps(
  masterSource: DownloadSource,
  allExistingSources: DownloadSource[],
  deps: SyncMasterDeps
): Promise<DownloadSource> {
  const now = new Date().toISOString();
  const fetchImpl = deps.fetchImpl;

  const res = await SourceSessionService.fetchTextWithSessionFallback(
    masterSource.url,
    { fetchImpl, timeoutMs: 30_000 }
  );
  const parsed = JSON.parse(res.text) as unknown;

  if (!isMasterManifestPayload(parsed)) {
    throw new Error("Invalid Master Link manifest JSON: missing sources array");
  }

  const standaloneByCanonical = new Map<string, DownloadSource>();
  for (const existing of allExistingSources) {
    if (existing.id === masterSource.id || existing.sourceKind === "master") {
      continue;
    }
    if (!existing.url) continue;
    standaloneByCanonical.set(canonicalizeSourceUrl(existing.url), existing);
    if (existing.sourceUrl) {
      standaloneByCanonical.set(
        canonicalizeSourceUrl(existing.sourceUrl),
        existing
      );
    }
  }

  const seenInManifest = new Set<string>();
  const childStatuses: MasterManifestChildStatus[] = [];

  for (const entry of parsed.sources) {
    if (!entry?.url || typeof entry.url !== "string") continue;
    const trimmedUrl = entry.url.trim();
    const canonicalUrl = canonicalizeSourceUrl(trimmedUrl);
    if (seenInManifest.has(canonicalUrl)) continue;
    seenInManifest.add(canonicalUrl);

    const kind = inferChildKind(entry);
    const childName = entry.name?.trim() || trimmedUrl;
    const existingIndividual =
      standaloneByCanonical.get(canonicalUrl) ??
      (entry.sourceUrl
        ? standaloneByCanonical.get(canonicalizeSourceUrl(entry.sourceUrl))
        : undefined);

    if (existingIndividual) {
      childStatuses.push({
        name: childName,
        url: trimmedUrl,
        canonicalUrl,
        kind,
        ...(entry.adapter ? { adapter: entry.adapter } : {}),
        ...(entry.sourceUrl ? { sourceUrl: entry.sourceUrl } : {}),
        status: existingIndividual.needsVerification
          ? "needs_verification"
          : (existingIndividual.status as string) === "FAILED"
            ? "failed"
            : "matched",
        downloadCount: existingIndividual.downloadCount || 0,
        lastError: existingIndividual.lastError ?? null,
        dedupedWithIndividual: true,
      });
      continue;
    }

    try {
      if (kind === "pc-port" && deps.syncPcPort) {
        const { updatedSource } = await deps.syncPcPort(
          {
            id: masterSource.id,
            name: childName,
            url: trimmedUrl,
            sourceUrl: entry.sourceUrl,
            sourceKind: "pc-port",
            adapter: entry.adapter ?? "exclusive-repacks",
            status: "PENDING_MATCHING" as DownloadSource["status"],
            downloadCount: 0,
            createdAt: masterSource.createdAt,
            isEnabled: masterSource.isEnabled !== false,
          },
          { fetchImpl, persistSourceRecord: false }
        );
        childStatuses.push({
          name: childName,
          url: trimmedUrl,
          canonicalUrl,
          kind: "pc-port",
          adapter: "exclusive-repacks",
          ...(updatedSource.sourceUrl
            ? { sourceUrl: updatedSource.sourceUrl }
            : {}),
          status: updatedSource.needsVerification
            ? "needs_verification"
            : (updatedSource.status as string) === "MATCHED"
              ? "matched"
              : "failed",
          downloadCount: updatedSource.downloadCount,
          lastError: updatedSource.lastError ?? null,
        });
      } else if (
        trimmedUrl.toLowerCase().includes("skidrowcodex") &&
        deps.syncSkidrow
      ) {
        const updated = await deps.syncSkidrow({
          id: createDeterministicSourceId(trimmedUrl),
          name: childName,
          url: trimmedUrl,
          status: "PENDING_MATCHING" as DownloadSource["status"],
          downloadCount: 0,
          createdAt: masterSource.createdAt,
          sourceKind: "hydra",
          isEnabled: true,
        });
        childStatuses.push({
          name: childName,
          url: trimmedUrl,
          canonicalUrl,
          kind: "hydra",
          status:
            (updated.status as string) === "MATCHED" ? "matched" : "failed",
          downloadCount: updated.downloadCount,
          lastError: updated.lastError ?? null,
        });
      } else if (
        trimmedUrl.toLowerCase().includes("ankergames.net") &&
        deps.syncAnker
      ) {
        const updated = await deps.syncAnker({
          id: createDeterministicSourceId(trimmedUrl),
          name: childName,
          url: trimmedUrl,
          status: "PENDING_MATCHING" as DownloadSource["status"],
          downloadCount: 0,
          createdAt: masterSource.createdAt,
          sourceKind: "hydra",
          isEnabled: true,
        });
        childStatuses.push({
          name: childName,
          url: trimmedUrl,
          canonicalUrl,
          kind: "hydra",
          status:
            (updated.status as string) === "MATCHED" ? "matched" : "failed",
          downloadCount: updated.downloadCount,
          lastError: updated.lastError ?? null,
        });
      } else {
        const fetched = await fetchDirectJsonSource(trimmedUrl, fetchImpl);
        childStatuses.push({
          name: childName || fetched.name,
          url: trimmedUrl,
          canonicalUrl,
          kind: "hydra",
          status: "matched",
          downloadCount: fetched.downloadCount,
          lastError: null,
        });
      }
    } catch (err) {
      const isCf = err instanceof CloudflareChallengeError;
      childStatuses.push({
        name: childName,
        url: trimmedUrl,
        canonicalUrl,
        kind,
        ...(entry.adapter ? { adapter: entry.adapter } : {}),
        ...(entry.sourceUrl ? { sourceUrl: entry.sourceUrl } : {}),
        status: isCf ? "needs_verification" : "failed",
        downloadCount: 0,
        lastError: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const matchedCount = childStatuses.filter((c) => c.status === "matched").length;
  const totalDownloads = childStatuses.reduce(
    (sum, c) => sum + (c.downloadCount || 0),
    0
  );
  const failedCount = childStatuses.length - matchedCount;

  return {
    ...masterSource,
    name: masterSource.name || parsed.name || "Cerberus Master Sources",
    sourceKind: "master",
    status: (matchedCount > 0
      ? "MATCHED"
      : "FAILED") as DownloadSource["status"],
    downloadCount: totalDownloads,
    fingerprint: masterSource.fingerprint || "master:cerberus-sources",
    isEnabled: masterSource.isEnabled !== false,
    needsVerification: childStatuses.some(
      (c) => c.status === "needs_verification"
    ),
    childSources: childStatuses,
    lastSyncAt: now,
    lastError:
      failedCount > 0
        ? `${matchedCount}/${childStatuses.length} origens ativas (${failedCount} com falha ou verificação pendente).`
        : null,
  };
}
