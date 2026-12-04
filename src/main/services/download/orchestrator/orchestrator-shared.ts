import { levelKeys } from "@main/level";
import { type Download } from "../../../../types";

export type ResumeDownloadStrategy = "interruptActive" | "queueIfActive";

export type ResumeIntent = ResumeDownloadStrategy | "queue";

export function getGameKey(download: Pick<Download, "shop" | "objectId">) {
  return levelKeys.game(download.shop, download.objectId);
}

export function asQueuedDownload(download: Download) {
  return {
    ...download,
    status: "paused" as const,
    queued: true,
    pinnedToHero: false,
    extracting: false,
    extractionProgress: 0,
  };
}

export function asPausedDownload(
  download: Download,
  status: "paused" | "error" = "paused"
) {
  return {
    ...download,
    status,
    queued: false,
    pinnedToHero: false,
    extracting: false,
    extractionProgress: 0,
  };
}

export function withInsertedId(ids: string[], id: string, targetIndex?: number) {
  const nextIds = ids.filter((entryId) => entryId !== id);
  const resolvedTargetIndex = Math.max(
    0,
    Math.min(targetIndex ?? nextIds.length, nextIds.length)
  );

  nextIds.splice(resolvedTargetIndex, 0, id);

  return nextIds;
}

export const NO_INTERNET_GRACE_MS = 15000;

export const RECONNECT_DEBOUNCE_MS = 2000;

export const DEBRID_PREPARATION_WINDOW_MS = 5 * 60 * 1000;

export const DEBRID_READINESS_POLL_MS = 5000;
