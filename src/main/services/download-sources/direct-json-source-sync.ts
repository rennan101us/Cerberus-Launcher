import crypto from "node:crypto";
import type { DownloadSource } from "@types";
import { SourceSessionService } from "./source-session-service.js";

export interface RawJsonDownloadSource {
  name?: unknown;
  downloads?: unknown;
}

export interface DirectJsonSourceResult {
  name: string;
  downloadCount: number;
  fingerprint: string;
  etag?: string;
}

function deriveNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const segment = parsed.pathname.split("/").filter(Boolean).pop();
    if (segment) {
      return decodeURIComponent(segment).replace(/\.json$/i, "");
    }
    return parsed.hostname;
  } catch {
    return "Custom Source";
  }
}

export function createDeterministicSourceId(url: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(url.trim())
    .digest("hex")
    .slice(0, 16);
  return `cerberus_src_${hash}`;
}

export async function fetchDirectJsonSource(
  url: string,
  fetchImpl?: typeof fetch,
  timeoutMs = 60_000
): Promise<DirectJsonSourceResult> {
  const { text: rawText, etag } =
    await SourceSessionService.fetchTextWithSessionFallback(url, {
      fetchImpl,
      timeoutMs,
      accept: "application/json, text/plain, */*",
    });

  const parsed = JSON.parse(rawText) as RawJsonDownloadSource;

  if (!parsed || !Array.isArray(parsed.downloads)) {
    throw new Error("Invalid download source JSON: missing downloads array");
  }

  const name =
    typeof parsed.name === "string" && parsed.name.trim().length > 0
      ? parsed.name.trim()
      : deriveNameFromUrl(url);

  const fingerprint = crypto
    .createHash("sha256")
    .update(rawText)
    .digest("hex");

  return {
    name,
    downloadCount: parsed.downloads.length,
    fingerprint,
    ...(etag ? { etag } : {}),
  };
}

export async function buildDirectDownloadSource(
  url: string,
  options?: { name?: string; fetchImpl?: typeof fetch }
): Promise<DownloadSource> {
  const fetched = await fetchDirectJsonSource(url, options?.fetchImpl);
  return {
    id: createDeterministicSourceId(url),
    name: options?.name?.trim() || fetched.name,
    url,
    status: "MATCHED" as DownloadSource["status"],
    downloadCount: fetched.downloadCount,
    fingerprint: fetched.fingerprint,
    isRemote: true,
    sourceKind: "hydra",
    isEnabled: true,
    needsVerification: false,
    lastError: null,
    lastSyncAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
}

export async function syncDirectDownloadSource(
  existing: DownloadSource,
  fetchImpl?: typeof fetch
): Promise<DownloadSource> {
  const fetched = await fetchDirectJsonSource(existing.url, fetchImpl);
  return {
    ...existing,
    name: existing.name || fetched.name,
    downloadCount: fetched.downloadCount,
    fingerprint: existing.fingerprint || fetched.fingerprint,
    status: "MATCHED" as DownloadSource["status"],
    needsVerification: false,
    lastError: null,
    lastSyncAt: new Date().toISOString(),
  };
}
