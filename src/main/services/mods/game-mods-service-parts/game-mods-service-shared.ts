import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const execFileAsync = promisify(execFile);

export interface InstalledModManifestEntry {
  id: string;
  source: "gamebanana" | "modrinth";
  name: string;
  author: string;
  summary: string;
  thumbnailUrl?: string | null;
  pageUrl: string;
  version?: string | null;
  category?: string | null;
  enabled: boolean;
  installPath: string;
  installedAt: string;
}

export interface InstalledModsManifest {
  mods: InstalledModManifestEntry[];
}

export const sanitizeFolderName = (value: string): string =>
  value
    .replace(/[:/\\?*"<>|]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
