import type { Dirent } from "node:fs";
import path from "node:path";
import type { KnownBinary } from "../known-binaries";
import { readPs4PkgInfo } from "../../ps4-pkg/ps4-pkg-info";
import { extOf, basenameNoExt, PS3_LAUNCHABLE_EXTS, PS1_PRIMARY_EXTS, PS1_PAIR_RULES, PS2_PRIMARY_EXTS, PS2_PAIR_RULES, isDirectoryMarker, matchesExtension } from "./scan-rom-folder-part-1";
import type { Candidate, GameGroup } from "./scan-rom-folder-part-1";

export const buildSidecarMap = (
  group: Candidate[],
  pairRules: Record<string, string[]>
): { sidecarOf: Map<string, Candidate[]>; skipped: Set<string> } => {
  const sidecarOf = new Map<string, Candidate[]>();
  const skipped = new Set<string>();
  for (const f of group) {
    const sidecarExts = pairRules[extOf(f.name)];
    if (!sidecarExts) continue;
    const base = basenameNoExt(f.name);
    const matched: Candidate[] = [];
    for (const other of group) {
      if (other === f || basenameNoExt(other.name) !== base) continue;
      if (sidecarExts.includes(extOf(other.name))) {
        matched.push(other);
        skipped.add(other.fullPath);
      }
    }
    sidecarOf.set(f.fullPath, matched);
  }
  return { sidecarOf, skipped };
};

export const collectSidecarExts = (
  pairRules: Record<string, string[]>
): Set<string> => {
  const exts = new Set<string>();
  for (const list of Object.values(pairRules)) {
    for (const ext of list) exts.add(ext);
  }
  return exts;
};

export const applyPairedRules = (
  group: Candidate[],
  primaryExts: Set<string>,
  pairRules: Record<string, string[]>
): GameGroup[] => {
  const m3u = group.filter((f) => extOf(f.name) === ".m3u");
  if (m3u.length > 0) return m3u.map((primary) => ({ primary, sidecars: [] }));

  const { sidecarOf, skipped } = buildSidecarMap(group, pairRules);
  const sidecarExts = collectSidecarExts(pairRules);

  const out: GameGroup[] = [];
  for (const f of group) {
    if (skipped.has(f.fullPath)) continue;
    const ext = extOf(f.name);
    if (primaryExts.has(ext)) {
      out.push({ primary: f, sidecars: sidecarOf.get(f.fullPath) ?? [] });
    } else if (sidecarExts.has(ext)) {
      out.push({ primary: f, sidecars: [] });
    }
  }
  return out;
};

export const applyPs3Rules = (group: Candidate[]): GameGroup[] =>
  group
    .filter((f) => PS3_LAUNCHABLE_EXTS.has(extOf(f.name)))
    .map((primary) => ({ primary, sidecars: [] }));

export const applySimpleRules = (group: Candidate[]): GameGroup[] =>
  group.map((primary) => ({ primary, sidecars: [] }));

export const dedupGames = (binary: KnownBinary, files: Candidate[]): GameGroup[] => {
  const markerDirs = files.filter((f) => f.isMarkerDir);
  const regular = files.filter((f) => !f.isMarkerDir);

  const byDir = new Map<string, Candidate[]>();
  for (const f of regular) {
    const parent = path.dirname(f.fullPath);
    const arr = byDir.get(parent) ?? [];
    arr.push(f);
    byDir.set(parent, arr);
  }

  const games: GameGroup[] = markerDirs.map((primary) => ({
    primary,
    sidecars: [],
  }));
  for (const [, group] of byDir) {
    switch (binary.system) {
      case "ps1":
        games.push(
          ...applyPairedRules(group, PS1_PRIMARY_EXTS, PS1_PAIR_RULES)
        );
        break;
      case "ps2":
        games.push(
          ...applyPairedRules(group, PS2_PRIMARY_EXTS, PS2_PAIR_RULES)
        );
        break;
      case "ps3":
        games.push(...applyPs3Rules(group));
        break;
      case "ps4":
      case "psp":
      case "dolphin":
        games.push(...applySimpleRules(group));
        break;
    }
  }
  return games;
};

export const collectEntry = (
  entry: Dirent,
  dir: string,
  binary: KnownBinary,
  scanSubfolders: boolean,
  candidates: Candidate[],
  queue: string[]
): void => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) {
    if (isDirectoryMarker(entry.name, binary.romDirectoryMarkers)) {
      const launchPath = binary.system === "psp" ? dir : full;
      candidates.push({
        fullPath: launchPath,
        name: path.basename(launchPath),
        isMarkerDir: true,
      });
    } else if (scanSubfolders) {
      queue.push(full);
    }
    return;
  }
  if (!entry.isFile()) return;
  if (matchesExtension(entry.name, binary.romExtensions)) {
    candidates.push({ fullPath: full, name: entry.name, isMarkerDir: false });
  }
};

export const PS4_OVERLAY_SUFFIXES = ["-UPDATE", "-patch", "-mods"];

export const isPs4OverlayDirectory = (directory: string): boolean =>
  PS4_OVERLAY_SUFFIXES.some((suffix) =>
    path.basename(directory).endsWith(suffix)
  );

export const matchesPs4EntryName = (entryName: string, expected: string): boolean =>
  process.platform === "win32"
    ? entryName.toLowerCase() === expected
    : entryName === expected;

export const isPs4GameDirectory = (entries: Dirent[]): boolean =>
  entries.some(
    (entry) => entry.isFile() && matchesPs4EntryName(entry.name, "eboot.bin")
  ) &&
  entries.some(
    (entry) => entry.isDirectory() && matchesPs4EntryName(entry.name, "sce_sys")
  );

export const findPs4PackageFiles = (directory: string, entries: Dirent[]): string[] =>
  entries
    .filter(
      (entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".pkg")
    )
    .map((entry) => path.join(directory, entry.name));

export const collectPs4Directory = (
  directory: string,
  entries: Dirent[],
  shouldDescend: boolean,
  candidates: Candidate[],
  queue: string[]
): void => {
  if (isPs4OverlayDirectory(directory)) return;

  if (isPs4GameDirectory(entries)) {
    candidates.push({
      fullPath: directory,
      name: path.basename(directory),
      isMarkerDir: true,
    });
    return;
  }

  for (const fullPath of findPs4PackageFiles(directory, entries)) {
    candidates.push({
      fullPath,
      name: path.basename(fullPath).slice(0, -".pkg".length),
      isMarkerDir: false,
    });
  }

  if (!shouldDescend) return;
  for (const entry of entries) {
    if (entry.isDirectory()) queue.push(path.join(directory, entry.name));
  }
};

export const keepPs4GamePkgs = async (candidates: Candidate[]) => {
  const kept: Candidate[] = [];
  const skipped: string[] = [];
  for (const candidate of candidates) {
    if (candidate.isMarkerDir) {
      kept.push(candidate);
      continue;
    }
    const info = await readPs4PkgInfo(candidate.fullPath).catch(() => null);
    if (info?.kind === "game" && !info.isDeltaPatch) kept.push(candidate);
    else skipped.push(candidate.fullPath);
  }
  return { kept, skipped };
};

export const collectEntries = (
  entries: Dirent[],
  dir: string,
  binary: KnownBinary,
  scanSubfolders: boolean,
  candidates: Candidate[],
  queue: string[],
  signal?: { cancelled: boolean }
): void => {
  for (const entry of entries) {
    if (signal?.cancelled) break;
    collectEntry(entry, dir, binary, scanSubfolders, candidates, queue);
  }
};
