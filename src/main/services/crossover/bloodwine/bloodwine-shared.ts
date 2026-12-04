import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const execFileAsync = promisify(execFile);

export const APPLE_GPTK_DOWNLOAD_URL =
  "https://developer.apple.com/download/all/?q=game%20porting%20toolkit";

export const WINE_CROSSOVER_RELEASES_API =
  "https://api.github.com/repos/Gcenx/macOS_Wine_builds/releases?per_page=10";

export const DXMT_RELEASES_API =
  "https://api.github.com/repos/3Shain/dxmt/releases/latest";

export const findDirRecursive = (
  root: string,
  targetName: string,
  maxDepth = 5
): string | null => {
  if (maxDepth < 0 || !fs.existsSync(root)) return null;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory() && entry.name === targetName) return full;
    if (entry.isDirectory() && !entry.name.startsWith(".")) {
      const found = findDirRecursive(full, targetName, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
};

export const readPlistVersion = async (
  plistPath: string
): Promise<string | null> => {
  if (!fs.existsSync(plistPath)) return null;
  try {
    const { stdout } = await execFileAsync(
      "/usr/bin/defaults",
      ["read", plistPath, "CFBundleShortVersionString"],
      { timeout: 3000 }
    );
    return stdout.trim() || null;
  } catch {
    return null;
  }
};
