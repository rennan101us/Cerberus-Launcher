import type { DownloadSource } from "@types";
import { DownloadSourceStatus } from "@shared";
import { orderBy } from "lodash-es";

export interface DownloadsSourcesSectionProps {
  className?: string;
}

export function sortDownloadSources(downloadSources: DownloadSource[]) {
  return orderBy(downloadSources, "createdAt", "desc");
}

export function isSyncingStatus(status: DownloadSourceStatus) {
  return (
    status === DownloadSourceStatus.PendingMatching ||
    status === DownloadSourceStatus.Matching
  );
}

export function getStatusLabel(status: DownloadSourceStatus) {
  switch (status) {
    case DownloadSourceStatus.Matched:
      return "Up to Date";
    case DownloadSourceStatus.Failed:
      return "Error";
    case DownloadSourceStatus.Dead:
      return "Offline";
    case DownloadSourceStatus.PendingMatching:
    case DownloadSourceStatus.Matching:
      return "Syncing";
  }
}

export function getStatusTone(status: DownloadSourceStatus) {
  switch (status) {
    case DownloadSourceStatus.Failed:
    case DownloadSourceStatus.Dead:
      return "error" as const;
    case DownloadSourceStatus.Matched:
      return "success" as const;
    default:
      return "default" as const;
  }
}

export const SETTINGS_TOAST_OPTIONS = {
  fallbackVisual: "settings" as const,
};
