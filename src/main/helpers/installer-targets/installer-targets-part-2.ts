import fs from "node:fs";
import path from "node:path";
import { getWindowsTargetDirectories, getWinePrefixTargetDirectories, getCrossOverTargetDirectories, isSkippedFolder, getChangedAt, MODIFICATION_TIME_TOLERANCE_MS, unique, isSameFolder, MAX_CHANGED_FOLDERS } from "./installer-targets-part-1";

export const getInstallerTargetDirectories = (
  downloadPath: string,
  winePrefixPath: string | null
) => {
  if (process.platform === "win32") {
    return getWindowsTargetDirectories(downloadPath);
  }

  if (process.platform === "linux") {
    return getWinePrefixTargetDirectories(winePrefixPath);
  }

  if (process.platform === "darwin") {
    return getCrossOverTargetDirectories(winePrefixPath);
  }

  return [];
};

export const listSubfoldersChangedSince = async (directory: string, since: number) => {
  const entries = await fs.promises
    .readdir(directory, { withFileTypes: true })
    .catch(() => []);

  const subfolders = await Promise.all(
    entries
      .filter(
        (entry) =>
          entry.isDirectory() && !isSkippedFolder(directory, entry.name)
      )
      .map(async (entry) => {
        const folderPath = path.join(directory, entry.name);
        const stats = await fs.promises.stat(folderPath).catch(() => null);
        const changedAt = stats ? getChangedAt(stats) : 0;

        return { folderPath, changedAt };
      })
  );

  return subfolders.filter(({ changedAt }) => changedAt >= since);
};

export const listFoldersChangedSince = async (
  directories: string[],
  since: number,
  excludedFolders: string[] = []
) => {
  const threshold = since - MODIFICATION_TIME_TOLERANCE_MS;

  const changed = (
    await Promise.all(
      directories.map((directory) =>
        listSubfoldersChangedSince(directory, threshold)
      )
    )
  ).flat();

  return unique(
    changed
      .filter(
        ({ folderPath }) =>
          !excludedFolders.some((excluded) =>
            isSameFolder(excluded, folderPath)
          )
      )
      .sort((a, b) => b.changedAt - a.changedAt)
      .map(({ folderPath }) => folderPath)
  ).slice(0, MAX_CHANGED_FOLDERS);
};
