export const REQUEST_TIMEOUT_MS = 15_000;

export const TORRENT_LIST_PAGE_LIMIT = 5000;

export const TORRENT_FILE_POLL_ATTEMPTS = 15;

export const TORRENT_FILE_POLL_DELAY_MS = 1000;

export interface RealDebridDownloadEntry {
  index: number;
  path: string;
  size: number;
  url: string;
  isLocked: boolean;
  sourcePath?: string;
  chunks?: number;
  isArchive?: boolean;
  resourceId?: string;
  preparedLink?: { url: string; resolvedAt: number };
}
