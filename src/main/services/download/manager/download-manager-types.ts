import type { Download } from "@types";

export const PREFLIGHT_MAX_ATTEMPTS = 3;
export const PREFLIGHT_RETRY_DELAY_MS = 1000;
export const PREFLIGHT_TIMEOUT_MS = 15_000;
export const TORRENT_START_TIMEOUT_MS = 10_000;
export const SELECTIVE_TORRENT_START_TIMEOUT_MS = 60_000;
export const SELECTIVE_TORRENT_METADATA_TIMEOUT_MS = 60_000;
export const MIN_BATCH_COMPLETION_RATIO = 0.95;
export const DEFAULT_REAL_DEBRID_CONNECTIONS = 4;
export const TORBOX_MAX_PARALLEL_RANGES = 256;
export const REAL_DEBRID_MAX_CONNECTIONS = 8;

export interface JsDownloadOptions {
  url: string;
  refreshUrl?: () => Promise<string>;
  savePath: string;
  filename?: string;
  headers?: Record<string, string>;
  allowParallelRanges?: boolean;
  parallelRangeConnections?: number;
  probeUnboundedRange?: boolean;
  totalSize?: number;
}

export interface PreparedJsDownload {
  uri: string;
  resolvedAt: number;
  options: JsDownloadOptions;
}

export interface JsBatchEntry {
  url?: string;
  filename: string;
  size?: number;
  isLocked?: boolean;
  fileId?: number;
  isZip?: boolean;
  resourceId?: string;
  preparedLink?: { url: string; resolvedAt: number };
  fileIndex?: number;
  sourcePath?: string;
  chunks?: number;
  headers?: Record<string, string>;
}

export interface JsBatchState {
  generation?: number;
  provider: "allDebrid" | "torBox" | "realDebrid" | "hoster";
  /** Resolves each hoster part with the single-link downloader options. */
  hosterDownload?: Download;
  downloadId: string;
  savePath: string;
  entries: JsBatchEntry[];
  torrentId?: number;
  sourceUri?: string;
  rootFolderName?: string;
  currentIndex: number;
  activeIndex: number;
  completedBytes: number;
  totalBytes: number;
  lastSpeedUpdate: number;
  bytesAtLastSpeedUpdate: number | null;
  batchSpeed: number;
}

export function realDebridConnections(chunks: number | undefined): number {
  if (!Number.isInteger(chunks) || !chunks || chunks < 1)
    return DEFAULT_REAL_DEBRID_CONNECTIONS;
  return Math.min(chunks, REAL_DEBRID_MAX_CONNECTIONS);
}
