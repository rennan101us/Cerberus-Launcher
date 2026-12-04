import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { GameUninstallOptions, GameUninstallPreview, GameUninstallResult } from "@types";

export const UNINSTALLER_IGNORED_DIRS = new Set([
  "redist",
  "_commonredist",
  "commonredist",
  "directx",
  "vcredist",
  "dotnet",
  "__macosx",
  "node_modules",
]);

export const ENGINE_SUBDIR_NAMES = new Set([
  "win64",
  "win32",
  "x64",
  "x86",
  "bin",
  "binaries",
  "ship",
  "release",
]);

export const MULTI_GAME_CONTAINER_NAMES = new Set([
  "dodi-repacks",
  "dodi repacks",
  "dodi",
  "fitgirl",
  "fitgirl repacks",
  "fitgirl-repacks",
  "repacks",
  "games",
  "jogos",
  "gog games",
  "epic games",
  "steam",
  "steamlibrary",
  "ubisoft",
  "ubisoft game launcher",
  "ea games",
  "origin games",
  "rockstar games",
  "emulations",
  "roms",
  "installers",
  "game installers",
]);

export function normalizeAlphaNum(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function unescapeRegValue(raw: string): string {
  return raw.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
}

export function tokenizeNormalized(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length >= 2);
}

export function isSafeRemovableInstallDir(dirPath: string): boolean {
  if (!dirPath || !dirPath.trim()) return false;
  const resolved = path.resolve(dirPath);
  if (resolved === "/" || resolved === path.resolve(os.homedir())) return false;

  const segments = resolved.split(path.sep).filter(Boolean);
  if (segments.length < 3) return false;

  const lower = resolved.toLowerCase();
  const baseLower = path.basename(resolved).toLowerCase();

  // Protect macOS system roots & Cerberus/CrossOver apps themselves
  if (
    lower === "/applications" ||
    lower === "/system" ||
    lower === "/library" ||
    lower === "/users" ||
    lower === "/volumes" ||
    lower === "/applications/crossover.app" ||
    lower === "/applications/cerberus.app"
  ) {
    return false;
  }

  // Protect /Volumes/<DriveName> root
  if (segments[0].toLowerCase() === "volumes" && segments.length === 2) {
    return false;
  }

  // Protect common Wine bottle / prefix / Windows system roots
  if (
    baseLower === "drive_c" ||
    baseLower === "program files" ||
    baseLower === "program files (x86)" ||
    baseLower === "programdata" ||
    baseLower === "windows" ||
    baseLower === "system32" ||
    baseLower === "syswow64" ||
    baseLower === "users" ||
    baseLower === "appdata" ||
    baseLower === "documents" ||
    baseLower === "desktop" ||
    baseLower === "downloads" ||
    baseLower === "bottles" ||
    baseLower === "steamapps" ||
    baseLower === "common" ||
    baseLower === "nxports" ||
    baseLower === "staging"
  ) {
    return false;
  }

  if (MULTI_GAME_CONTAINER_NAMES.has(baseLower)) {
    return false;
  }

  const parentBaseLower = path.basename(path.dirname(resolved)).toLowerCase();
  if (parentBaseLower === "bottles" || parentBaseLower === "users") {
    return false;
  }

  return true;
}

export function findUninstallerInDirectory(
  installDir: string,
  maxDepth = 2
): string | null {
  if (!installDir || !fs.existsSync(installDir)) return null;

  const candidates: Array<{ filePath: string; score: number; depth: number }> =
    [];

  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          depth < maxDepth &&
          !UNINSTALLER_IGNORED_DIRS.has(entry.name.toLowerCase())
        ) {
          walk(fullPath, depth + 1);
        }
        continue;
      }
      if (!entry.isFile()) continue;

      const lower = entry.name.toLowerCase();
      if (!lower.endsWith(".exe")) continue;

      let score = -1;
      if (/^unins\d*\.exe$/i.test(lower)) score = 100;
      else if (lower === "uninstall.exe") score = 95;
      else if (/^uninst.*\.exe$/i.test(lower)) score = 80;
      else if (lower.includes("uninst")) score = 60;

      if (score > 0) {
        candidates.push({ filePath: fullPath, score, depth });
      }
    }
  };

  walk(installDir, 0);
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.depth !== b.depth) return a.depth - b.depth;
    return a.filePath.localeCompare(b.filePath);
  });

  return candidates[0].filePath;
}

export function extractExecutableFromUninstallString(rawValue: string): string | null {
  const unescaped = unescapeRegValue(rawValue).trim();
  if (!unescaped) return null;

  if (unescaped.startsWith('"')) {
    const endQuote = unescaped.indexOf('"', 1);
    if (endQuote > 1) {
      const inside = unescaped.slice(1, endQuote).trim();
      if (inside.toLowerCase().endsWith(".exe")) {
        return inside;
      }
    }
  }

  const exeMatch = unescaped.match(
    /([a-zA-Z]:\\[^"*?<>|\r\n]+?\.exe)(?=\s|$|")/i
  );
  if (exeMatch?.[1]) {
    return exeMatch[1].trim();
  }

  return null;
}

export function parseWineRegistryUninstallString(
  systemRegContent: string,
  gameTitle: string,
  installDir?: string | null
): string | null {
  if (!systemRegContent) return null;

  const lines = systemRegContent.split(/\r?\n/);
  const uninstallSectionRe =
    /^\[.*\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\([^\]]+)\]/i;

  const targetAlpha = normalizeAlphaNum(gameTitle);
  const targetTokens = tokenizeNormalized(gameTitle);
  const installBaseLower = installDir
    ? path.basename(installDir).toLowerCase()
    : "";

  let inTargetSection = false;
  let currentProps: Record<string, string> = {};
  const entries: Array<Record<string, string>> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("[")) {
      if (inTargetSection && Object.keys(currentProps).length > 0) {
        entries.push(currentProps);
      }
      currentProps = {};
      const normalizedHeader = line.replace(/\\+/g, "\\");
      inTargetSection = uninstallSectionRe.test(normalizedHeader);
      continue;
    }

    if (!inTargetSection || !line) continue;
    const match = line.match(/^"([^"]+)"="(.*)"$/);
    if (match) {
      currentProps[match[1]] = unescapeRegValue(match[2]);
    }
  }
  if (inTargetSection && Object.keys(currentProps).length > 0) {
    entries.push(currentProps);
  }

  for (const entry of entries) {
    const displayName = entry.DisplayName || "";
    const installLoc = (entry.InstallLocation || "").replace(/\\+$/, "");
    const rawCmd = entry.UninstallString || entry.QuietUninstallString || "";
    if (!rawCmd) continue;

    let matches = false;
    if (installBaseLower && installLoc) {
      const locBase =
        installLoc
          .split(/[/\\]+/)
          .pop()
          ?.toLowerCase() || "";
      if (locBase && locBase === installBaseLower) {
        matches = true;
      }
    }

    if (!matches && displayName && targetAlpha.length >= 3) {
      const entryAlpha = normalizeAlphaNum(displayName);
      if (entryAlpha === targetAlpha) {
        matches = true;
      } else if (targetTokens.length >= 2) {
        const entryTokens = new Set(tokenizeNormalized(displayName));
        const allPresent = targetTokens.every((t) => entryTokens.has(t));
        if (allPresent) matches = true;
      }
    }

    if (matches) {
      const exePath = extractExecutableFromUninstallString(rawCmd);
      if (exePath) return exePath;
    }
  }

  return null;
}

export function mapWineWindowsPathToPosix(
  winPath: string,
  bottleDir: string
): string | null {
  if (!winPath) return null;
  const trimmed = winPath.trim().replace(/^"+|"+$/g, "");
  const match = trimmed.match(/^([a-zA-Z]):\\(.*)$/);
  if (!match) return null;

  const drive = match[1].toUpperCase();
  const relSegments = match[2].split(/\\+/).filter(Boolean);

  if (drive === "C") {
    return path.join(bottleDir, "drive_c", ...relSegments);
  }
  if (drive === "Z") {
    return path.join("/", ...relSegments);
  }

  const dosDevice = path.join(
    bottleDir,
    "dosdevices",
    `${drive.toLowerCase()}:`
  );
  try {
    const realTarget = fs.realpathSync(dosDevice);
    return path.join(realTarget, ...relSegments);
  } catch {
    return null;
  }
}

export async function computePathsSizeBytes(paths: string[]): Promise<number> {
  const uniqueResolved = Array.from(
    new Set(paths.filter(Boolean).map((p) => path.resolve(p)))
  ).sort((a, b) => a.length - b.length);

  // Drop child paths whose ancestor is already included
  const topLevelPaths: string[] = [];
  for (const candidate of uniqueResolved) {
    const coveredByParent = topLevelPaths.some((parent) => {
      const rel = path.relative(parent, candidate);
      return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
    });
    if (!coveredByParent) {
      topLevelPaths.push(candidate);
    }
  }

  let total = 0;

  const walk = async (target: string) => {
    let stat: fs.Stats;
    try {
      stat = await fs.promises.lstat(target);
    } catch {
      return;
    }

    if (stat.isSymbolicLink()) return;
    if (stat.isFile()) {
      total += stat.size;
      return;
    }
    if (stat.isDirectory()) {
      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(target, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        await walk(path.join(target, entry.name));
      }
    }
  };

  for (const p of topLevelPaths) {
    await walk(p);
  }

  return total;
}

export function formatMegabytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return "< 0.1 MB";
  return `${mb.toFixed(1)} MB`;
}

export function deduplicateExistingPaths(
  candidates: Array<string | null | undefined>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of candidates) {
    if (!raw || !raw.trim()) continue;
    const resolved = path.resolve(raw);
    if (seen.has(resolved)) continue;
    if (!fs.existsSync(resolved)) continue;
    seen.add(resolved);
    result.push(resolved);
  }
  return result;
}

export async function buildSwitchUninstallPreview(params: {
  titleId: string;
  title: string;
  appPath: string | null;
  stagingDir: string;
  canonicalDataDir: string;
  appSupportDir: string;
  cachesDir?: string | null;
}): Promise<GameUninstallPreview> {
  const upTid = params.titleId.toUpperCase();
  const lowTid = params.titleId.toLowerCase();
  const normalizedTitle = normalizeAlphaNum(params.title);

  const installPath =
    params.appPath &&
    params.appPath.toLowerCase().endsWith(".app") &&
    fs.existsSync(params.appPath)
      ? path.resolve(params.appPath)
      : null;

  const stagingCandidates: string[] = [];
  if (params.stagingDir && fs.existsSync(params.stagingDir)) {
    try {
      const entries = fs.readdirSync(params.stagingDir, {
        withFileTypes: true,
      });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith(".")) continue;
        const lowerName = entry.name.toLowerCase();
        const alphaName = normalizeAlphaNum(entry.name);
        if (
          (lowTid && lowerName.includes(lowTid)) ||
          (normalizedTitle.length >= 4 && alphaName === normalizedTitle)
        ) {
          stagingCandidates.push(path.join(params.stagingDir, entry.name));
        }
      }
    } catch {
      // ignore unreadable staging root
    }
  }

  for (const baseDir of [params.canonicalDataDir, params.appSupportDir]) {
    if (!baseDir) continue;
    stagingCandidates.push(path.join(baseDir, upTid, "temp"));
    stagingCandidates.push(path.join(baseDir, upTid, "pso_archive"));
  }
  if (params.cachesDir) {
    stagingCandidates.push(path.join(params.cachesDir, upTid));
  }

  const savePaths = deduplicateExistingPaths([
    path.join(params.canonicalDataDir, upTid, "save"),
    path.join(params.appSupportDir, upTid, "save"),
  ]);

  const stagingPaths = deduplicateExistingPaths(stagingCandidates);

  const [installSizeBytes, saveSizeBytes, stagingSizeBytes] = await Promise.all(
    [
      installPath ? computePathsSizeBytes([installPath]) : Promise.resolve(0),
      computePathsSizeBytes(savePaths),
      computePathsSizeBytes(stagingPaths),
    ]
  );

  return {
    kind: "switch",
    canUninstall: Boolean(installPath),
    installPath,
    installSizeBytes,
    uninstallerPath: null,
    uninstallerSource: null,
    savePaths,
    saveSizeBytes,
    stagingPaths,
    stagingSizeBytes,
    bottleName: null,
  };
}

export async function executeSwitchUninstall(
  preview: GameUninstallPreview,
  options: GameUninstallOptions
): Promise<GameUninstallResult> {
  const removedPaths: string[] = [];
  const warnings: string[] = [];

  if (
    preview.installPath &&
    preview.installPath.toLowerCase().endsWith(".app") &&
    isSafeRemovableInstallDir(preview.installPath) &&
    fs.existsSync(preview.installPath)
  ) {
    try {
      await fs.promises.rm(preview.installPath, {
        recursive: true,
        force: true,
      });
      removedPaths.push(preview.installPath);
    } catch (err) {
      warnings.push(
        `Falha ao remover .app (${preview.installPath}): ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  if (options.deleteStaging) {
    for (const stagingPath of preview.stagingPaths) {
      if (!fs.existsSync(stagingPath)) continue;
      if (!isSafeRemovableInstallDir(stagingPath)) continue;
      try {
        await fs.promises.rm(stagingPath, { recursive: true, force: true });
        removedPaths.push(stagingPath);
      } catch (err) {
        warnings.push(
          `Falha ao remover staging (${stagingPath}): ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    }
  }

  if (options.deleteSaves) {
    for (const savePath of preview.savePaths) {
      if (!fs.existsSync(savePath)) continue;
      try {
        await fs.promises.rm(savePath, { recursive: true, force: true });
        removedPaths.push(savePath);
      } catch (err) {
        warnings.push(
          `Falha ao remover save (${savePath}): ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    }
  }

  return {
    ok: removedPaths.length > 0 || warnings.length === 0,
    uninstallerRan: false,
    removedPaths,
    warnings,
  };
}
