import type { StoreDownloadProgress } from "@types";

export interface GogInstallerFile {
  id: string;
  name: string;
  size: number;
  downlink: string;
}

export interface GogInstaller {
  id: string;
  name: string;
  os: "mac" | "windows" | "linux";
  language: string;
  version: string;
  totalSize: number;
  files: GogInstallerFile[];
}

export interface GogProductDownloads {
  gameId: string;
  title: string;
  macInstallers: GogInstaller[];
  windowsInstallers: GogInstaller[];
}

export interface ActiveGogDownload {
  gameId: string;
  title: string;
  targetDir: string;
  cancelled: boolean;
  abortController: AbortController;
  progress: StoreDownloadProgress;
}

export const sanitizeGogFolderName = (title: string, gameId: string): string => {
  const safe = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, " ").replace(/\s+/g, " ").trim();
  return `${safe || "GogGame"}_${gameId}`;
};
