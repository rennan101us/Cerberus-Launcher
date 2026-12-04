import { execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import type { StoreDownloadProgress } from "@types";

export const execFileAsync = promisify(execFile);

export const DEPOT_DOWNLOADER_VERSION = "DepotDownloader_3.4.0";

export const sanitizeFolderName = (title: string, appId: string) => {
  const safe = title
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${safe || `SteamApp`}_${appId}`;
};

export interface ActiveDepotDownload {
  appId: string;
  title: string;
  targetDir: string;
  child?: ChildProcess;
  cancelled: boolean;
  progress: StoreDownloadProgress;
}
