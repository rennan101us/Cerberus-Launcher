import fs from "node:fs";
import path from "node:path";

import type { Download } from "@types";
import { logger } from "@main/services/logger";
import { getDownloadsPath } from "@main/events/helpers/get-downloads-path";
import {
  isRedistributableDirectory,
  isThirdPartyInstallerPath,
} from "./game-executable-ranking";

const MAX_INSTALLER_DEPTH = 2;

const INSTALLER_NAME_PATTERNS = [
  /^setup\.exe$/,
  /^(setup|install|installer).*\.exe$/,
  /.*(setup|install|installer).*\.exe$/,
  /^autorun\.exe$/,
  /.*\.msi$/,
  /^(setup|install|installer).*\.(bat|cmd)$/,
];

interface InstallerCandidate {
  filePath: string;
  depth: number;
  priority: number;
}

const installerPriorityOf = (fileName: string) =>
  INSTALLER_NAME_PATTERNS.findIndex((pattern) =>
    pattern.test(fileName.toLowerCase())
  );

export const isInstallerExecutableName = (filePathOrName: string): boolean => {
  const baseName = path.basename(filePathOrName).toLowerCase();
  return (
    installerPriorityOf(baseName) !== -1 ||
    /^unins\d*\.exe$/i.test(baseName) ||
    baseName === "uninstall.exe"
  );
};

const collectInstallerCandidates = async (
  rootPath: string,
  directoryPath: string,
  depth: number
): Promise<InstallerCandidate[]> => {
  let entries: fs.Dirent[];

  try {
    entries = await fs.promises.readdir(directoryPath, { withFileTypes: true });
  } catch (err) {
    logger.error(
      `[findGameInstaller] Error reading folder ${directoryPath}:`,
      err
    );
    return [];
  }

  const candidates: InstallerCandidate[] = [];
  const subdirectories: string[] = [];

  for (const entry of entries) {
    const entryPath = path.join(directoryPath, entry.name);

    if (entry.isDirectory()) {
      if (
        depth < MAX_INSTALLER_DEPTH &&
        !isRedistributableDirectory(entry.name)
      ) {
        subdirectories.push(entryPath);
      }
      continue;
    }

    if (!entry.isFile()) continue;

    const priority = installerPriorityOf(entry.name);
    if (priority === -1) continue;
    if (isThirdPartyInstallerPath(path.relative(rootPath, entryPath))) continue;

    candidates.push({ filePath: entryPath, depth, priority });
  }

  const nestedCandidates = await Promise.all(
    subdirectories.map((subdirectory) =>
      collectInstallerCandidates(rootPath, subdirectory, depth + 1)
    )
  );

  return [...candidates, ...nestedCandidates.flat()];
};

const SECONDARY_INSTALLER_PATTERN =
  /(?:^|[_\-. ])(?:dlc|patch|update|addon|soundtrack|ost)(?:[_\-. ]|$)/;

const isSecondaryInstaller = (filePath: string) =>
  SECONDARY_INSTALLER_PATTERN.test(path.basename(filePath).toLowerCase());

const compareCandidates = (a: InstallerCandidate, b: InstallerCandidate) =>
  a.depth - b.depth ||
  a.priority - b.priority ||
  Number(isSecondaryInstaller(a.filePath)) -
    Number(isSecondaryInstaller(b.filePath)) ||
  path.basename(a.filePath).length - path.basename(b.filePath).length;

export const findGameInstaller = async (
  folderPath: string
): Promise<string | null> => {
  const candidates = await collectInstallerCandidates(
    folderPath,
    folderPath,
    0
  );
  candidates.sort(compareCandidates);
  const [best, runnerUp] = candidates;

  if (!best) return null;
  if (runnerUp && compareCandidates(best, runnerUp) === 0) return null;

  return best.filePath;
};

const normalizeFolderMatchTitle = (value: string): string =>
  value
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
    .replace(
      /\b(fitgirl|dodi|repack|repacks|portable|gog|codex|skidrow|rune|tenoke|elamigos|build|update|v?\d+(?:\.\d+)+)\b/gi,
      " "
    )
    .replace(/['’]s\b/gi, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const matchesDownloadTitleFolder = (
  folderName: string,
  downloadTitle: string
): boolean => {
  const a = normalizeFolderMatchTitle(folderName);
  const b = normalizeFolderMatchTitle(downloadTitle);
  if (!a || !b) return false;
  if (a === b) return true;

  const tokensA = new Set(a.split(" ").filter((t) => t.length >= 2));
  const tokensB = new Set(b.split(" ").filter((t) => t.length >= 2));
  if (tokensA.size === 0 || tokensB.size === 0) return false;

  let shared = 0;
  for (const token of tokensB) {
    if (tokensA.has(token)) shared++;
  }
  return shared / tokensB.size >= 0.8;
};

export const getDownloadFolderPath = async (download: Download) => {
  const baseDir = download.downloadPath ?? (await getDownloadsPath());
  const directPath = download.folderName
    ? path.join(baseDir, download.folderName)
    : null;

  if (directPath && fs.existsSync(directPath)) {
    return directPath;
  }

  // Fallback: match folder by folderName/title hint in baseDir (or baseDir/Cerberus)
  const hint =
    download.folderName ?? (download as Download & { title?: string }).title;
  if (hint) {
    const searchRoots = [baseDir, path.join(baseDir, "Cerberus")];
    for (const root of searchRoots) {
      const entries = await fs.promises
        .readdir(root, { withFileTypes: true })
        .catch(() => [] as fs.Dirent[]);
      const matched = entries.find(
        (entry) =>
          entry.isDirectory() && matchesDownloadTitleFolder(entry.name, hint)
      );
      if (matched) {
        return path.join(root, matched.name);
      }
    }
  }

  return directPath;
};

export const getSourceArchivePath = async (download: Download) => {
  if (!download.sourceArchiveName) return null;

  const downloadPath = download.downloadPath ?? (await getDownloadsPath());
  const archivePath = path.join(downloadPath, download.sourceArchiveName);
  const folderPath = await getDownloadFolderPath(download);
  const relativePath = path.relative(downloadPath, archivePath);

  if (archivePath === folderPath) return null;
  if (
    relativePath.split(path.sep)[0] === ".." ||
    path.isAbsolute(relativePath)
  ) {
    return null;
  }

  return archivePath;
};

export const findSourceArchiveFile = async (download: Download) => {
  const archivePath = await getSourceArchivePath(download);
  if (!archivePath) return null;

  const stats = await fs.promises.stat(archivePath).catch(() => null);
  return stats?.isFile() ? archivePath : null;
};

const ARCHIVE_VOLUME_PATTERNS = [
  /^(.*)\.part\d+\.rar$/i,
  /^(.*\.(?:7z|zip|rar))\.\d{3}$/i,
  /^(.*)\.(?:rar|r\d{2})$/i,
];

const readArchiveVolume = (fileName: string) => {
  for (const pattern of ARCHIVE_VOLUME_PATTERNS) {
    const match = pattern.exec(fileName);
    if (match) {
      const base =
        process.platform === "win32" ? match[1].toLowerCase() : match[1];
      return { pattern, base };
    }
  }

  return null;
};

export const listArchiveVolumes = async (archivePath: string) => {
  const archive = readArchiveVolume(path.basename(archivePath));
  if (!archive) return [archivePath];

  const directory = path.dirname(archivePath);
  const entries = await fs.promises
    .readdir(directory, { withFileTypes: true })
    .catch(() => []);

  const volumes = entries
    .filter((entry) => {
      if (!entry.isFile()) return false;
      const volume = readArchiveVolume(entry.name);
      return (
        volume?.pattern === archive.pattern && volume.base === archive.base
      );
    })
    .map((entry) => path.join(directory, entry.name));

  return volumes.length > 0 ? volumes : [archivePath];
};

export const findDownloadInstaller = async (
  download: Download | undefined | null
): Promise<string | null> => {
  if (!download) return null;

  const folderPath = await getDownloadFolderPath(download);
  if (!folderPath) return null;

  if (download.shop === "gog") {
    if (process.platform === "darwin" && download.gog?.platform !== "windows") {
      const native = await findDownloadMacTarget(download);
      if (native) return native.path;
      if (download.gog?.platform === "mac") return null;
    }
    const chosen = await getGogInstallerCandidate(folderPath, download.gog?.installerFile);
    if (chosen && isInstallerExecutableName(chosen)) return chosen;
  }

  const stats = await fs.promises.stat(folderPath).catch(() => null);
  if (!stats?.isDirectory()) return null;

  return findGameInstaller(folderPath);
};

const getGogInstallerCandidate = async (root: string, file?: string) => {
  if (!file || path.basename(file) !== file || file === "." || file === "..") return null;
  const candidate = path.join(root, file);
  const stat = await fs.promises.lstat(candidate).catch(() => null);
  return stat?.isFile() ? candidate : null;
};

type MacTarget = { kind: "app" | "package"; path: string };

const findMacTargets = async (target: string, packages: RegExp, depth = 0): Promise<MacTarget[]> => {
  const stat = await fs.promises.lstat(target).catch(() => null);
  if (stat?.isFile() && packages.test(target)) return [{ kind: "package", path: target }];
  if (!stat?.isDirectory()) return [];
  if (target.toLowerCase().endsWith(".app")) {
    const info = await fs.promises.lstat(path.join(target, "Contents", "Info.plist")).catch(() => null);
    return info?.isFile() ? [{ kind: "app", path: target }] : [];
  }
  if (depth > MAX_INSTALLER_DEPTH) return [];
  const entries = await fs.promises.readdir(target, { withFileTypes: true }).catch(() => []);
  const results = await Promise.all(entries
    .filter((entry) => !entry.name.startsWith(".") && !entry.isSymbolicLink())
    .map((entry) => findMacTargets(path.join(target, entry.name), packages, depth + 1)));
  return results.flat();
};

export const findDownloadMacTarget = async (download: Download): Promise<MacTarget | null> => {
  if (download.gog?.platform === "windows") return null;
  const root = await getDownloadFolderPath(download);
  if (!root) return null;
  const packages = download.shop === "gog" ? /\.(dmg|pkg)$/i : /\.(dmg|pkg|iso)$/i;
  if (download.shop === "gog") {
    const relative = path.relative(download.downloadPath, root);
    if (!relative || relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) return null;
    const rootStat = await fs.promises.lstat(root).catch(() => null);
    if (!rootStat || rootStat.isSymbolicLink()) return null;
  }
  const selected = await getGogInstallerCandidate(root, download.gog?.installerFile);
  if (selected && packages.test(selected)) return { kind: "package", path: selected };
  const candidates = await findMacTargets(root, packages);
  if (download.shop !== "gog") {
    return candidates.find((candidate) => candidate.kind === "app") ?? candidates[0] ?? null;
  }
  return candidates.length === 1 ? candidates[0] : null;
};
