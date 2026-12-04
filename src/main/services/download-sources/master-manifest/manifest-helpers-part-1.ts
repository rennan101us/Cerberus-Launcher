import type { DownloadSource, MasterSourceManifestEntry } from "@types";
import { createDeterministicSourceId } from "../direct-json-source-sync.js";
import { isExclusiveRepacksUrl } from "../../pc-port/pc-port-parser.js";

export const MASTER_MANIFEST_SCHEMA = "cerberus-source-manifest/v1";

export interface MasterSourceManifest {
  schema?: string;
  name?: string;
  version?: string;
  updatedAt?: string;
  sources: MasterSourceManifestEntry[];
}

export function canonicalizeSourceUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase();
    parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return parsed.toString();
  } catch {
    return rawUrl.trim().replace(/\/+$/, "").toLowerCase();
  }
}

export function isMasterManifestPayload(
  parsed: unknown
): parsed is MasterSourceManifest {
  if (!parsed || typeof parsed !== "object") return false;
  const obj = parsed as Record<string, unknown>;
  if (obj.schema === MASTER_MANIFEST_SCHEMA && Array.isArray(obj.sources)) {
    return true;
  }
  return (
    Array.isArray(obj.sources) &&
    obj.sources.length > 0 &&
    obj.sources.every(
      (entry) =>
        Boolean(entry) &&
        typeof entry === "object" &&
        typeof (entry as Record<string, unknown>).url === "string"
    )
  );
}

export function isPcPortSourceLike(
  source?: Partial<DownloadSource> | null
): boolean {
  if (!source) return false;
  return (
    source.sourceKind === "pc-port" ||
    source.adapter === "exclusive-repacks" ||
    isExclusiveRepacksUrl(source.url)
  );
}

export function hasActivePcPortSource(sources: DownloadSource[]): boolean {
  return sources.some((src) => {
    if (src.isEnabled === false) return false;
    if (isPcPortSourceLike(src)) return true;
    return (
      src.sourceKind === "master" &&
      Boolean(src.childSources?.some((child) => child.kind === "pc-port"))
    );
  });
}

export function isSpecialNonJsonUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes("skidrowcodex") ||
    lower.includes("ankergames.net") ||
    isExclusiveRepacksUrl(url)
  );
}

export function resolveEffectiveHydraSources(
  sources: DownloadSource[]
): DownloadSource[] {
  const effective: DownloadSource[] = [];
  const seenCanonicalUrls = new Set<string>();

  for (const src of sources) {
    if (src.isEnabled === false || !src.url) continue;
    if (
      src.sourceKind === "switch" ||
      src.sourceKind === "pc-port" ||
      src.sourceKind === "master" ||
      isSpecialNonJsonUrl(src.url)
    ) {
      continue;
    }

    const canonical = canonicalizeSourceUrl(src.url);
    if (seenCanonicalUrls.has(canonical)) continue;
    seenCanonicalUrls.add(canonical);
    effective.push(src);
  }

  for (const src of sources) {
    if (src.isEnabled === false || src.sourceKind !== "master") continue;
    for (const child of src.childSources ?? []) {
      if (child.kind !== "hydra" || !child.url) continue;
      if (isSpecialNonJsonUrl(child.url)) continue;

      const canonical = canonicalizeSourceUrl(child.url);
      if (seenCanonicalUrls.has(canonical)) continue;
      seenCanonicalUrls.add(canonical);

      effective.push({
        id: createDeterministicSourceId(child.url),
        name: child.name,
        url: child.url,
        status: (child.status === "matched"
          ? "MATCHED"
          : "FAILED") as DownloadSource["status"],
        downloadCount: child.downloadCount,
        sourceKind: "hydra",
        isEnabled: true,
        createdAt: src.createdAt,
        needsVerification: child.status === "needs_verification",
      });
    }
  }

  return effective;
}

export interface SyncMasterDeps {
  fetchImpl?: typeof fetch;
  syncPcPort?: (
    source: DownloadSource,
    options?: { fetchImpl?: typeof fetch; persistSourceRecord?: boolean }
  ) => Promise<{ updatedSource: DownloadSource }>;
  syncSkidrow?: (source: DownloadSource) => Promise<DownloadSource>;
  syncAnker?: (source: DownloadSource) => Promise<DownloadSource>;
}

export function inferChildKind(
  entry: MasterSourceManifestEntry
): "hydra" | "pc-port" | "switch" {
  if (entry.kind === "pc-port" || entry.adapter === "exclusive-repacks") {
    return "pc-port";
  }
  if (
    isExclusiveRepacksUrl(entry.url) ||
    isExclusiveRepacksUrl(entry.sourceUrl)
  ) {
    return "pc-port";
  }
  if (entry.kind === "switch") return "switch";
  return "hydra";
}
