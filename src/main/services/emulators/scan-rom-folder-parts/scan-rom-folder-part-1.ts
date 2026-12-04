import { promises as fs } from "node:fs";
import type { Dirent } from "node:fs";
import path from "node:path";
import { resolveSniffTarget, sniffDiscImage } from "../sniff-disc-platform";
import type { EmulatorSystem } from "@types";

export const MAX_COLLECTED_FILES = 50_000;

export interface ScannedGame {
  primaryPath: string;
  name: string;
  sizeBytes: number;
  wrongPlatform: boolean;
}

export interface ScanResult {
  fileCount: number;
  sizeBytes: number;
  games: ScannedGame[];
  unsupportedPackages: string[];
}

export interface ScanProgress {
  processed: number;
  total: number;
  currentFile: string | null;
  kept: number;
}

export interface ScanOptions {
  onProgress?: (p: ScanProgress) => void;
  signal?: { cancelled: boolean };
}

export interface Candidate {
  fullPath: string;
  name: string;
  isMarkerDir: boolean;
}

export const matchesExtension = (name: string, extensions: string[]): boolean => {
  const lower = name.toLowerCase();
  return extensions.some((ext) => lower.endsWith(ext));
};

export const isDirectoryMarker = (name: string, markers: string[]): boolean =>
  markers.length > 0 && markers.includes(name);

export const extOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
};

export const basenameNoExt = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
};

export const PS1_PRIMARY_EXTS = new Set([
  ".cue",
  ".ccd",
  ".mds",
  ".chd",
  ".pbp",
  ".iso",
  ".ecm",
]);

export const PS1_PAIR_RULES: Record<string, string[]> = {
  ".cue": [".bin"],
  ".ccd": [".img", ".sub"],
  ".mds": [".mdf"],
};

export const PS2_PRIMARY_EXTS = new Set([
  ".iso",
  ".chd",
  ".cso",
  ".zso",
  ".gz",
  ".nrg",
  ".cue",
  ".mds",
]);

export const PS2_PAIR_RULES: Record<string, string[]> = {
  ".cue": [".bin"],
  ".mds": [".mdf"],
};

export const PS3_LAUNCHABLE_EXTS = new Set([".iso", ".pkg", ".elf", ".self"]);

export const SNIFFABLE_EXTS = new Set([
  ".cue",
  ".iso",
  ".img",
  ".mds",
  ".ccd",
  ".bin",
  ".mdf",
]);

export const PS3_INTERNAL_FILES = new Set(["eboot.bin", "param.sfo", "ps3_disc.sfb"]);

export const DIR_SIZE_ENTRY_CAP = 100_000;

export const safeRealpath = async (p: string): Promise<string | null> => {
  try {
    return await fs.realpath(p);
  } catch {
    return null;
  }
};

export const safeReaddirTypes = async (dir: string): Promise<Dirent[] | null> => {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
};

export const safeStatSize = async (p: string): Promise<number | null> => {
  try {
    return (await fs.stat(p)).size;
  } catch {
    return null;
  }
};

export const safeFileSize = async (p: string): Promise<number> =>
  (await safeStatSize(p)) ?? 0;

export interface DirectorySizeState {
  total: number;
  visited: number;
  queue: string[];
}

export const addDirectoryEntries = async (
  directory: string,
  entries: Dirent[],
  state: DirectorySizeState,
  signal?: { cancelled: boolean }
): Promise<boolean> => {
  for (const entry of entries) {
    if (signal?.cancelled) return false;
    if (state.visited++ > DIR_SIZE_ENTRY_CAP) return true;

    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      state.queue.push(fullPath);
      continue;
    }
    if (entry.isFile()) state.total += await safeFileSize(fullPath);
  }

  return false;
};

export const computeDirSize = async (
  root: string,
  signal?: { cancelled: boolean }
): Promise<number> => {
  const state: DirectorySizeState = {
    total: 0,
    visited: 0,
    queue: [root],
  };
  const seen = new Set<string>();
  for (
    let directory = state.queue.shift();
    directory !== undefined;
    directory = state.queue.shift()
  ) {
    if (signal?.cancelled) break;
    const real = await safeRealpath(directory);
    if (real === null || seen.has(real)) continue;
    seen.add(real);
    const entries = await safeReaddirTypes(directory);
    if (!entries) continue;
    const reachedEntryCap = await addDirectoryEntries(
      directory,
      entries,
      state,
      signal
    );
    if (reachedEntryCap) return state.total;
  }
  return state.total;
};

export type GameClassification = "ok" | "wrong-platform" | "skip";

export const classifyForSystem = async (
  candidate: Candidate,
  system: EmulatorSystem
): Promise<GameClassification> => {
  if (candidate.isMarkerDir) return "ok";
  const ext = extOf(candidate.name);

  if (system === "ps3") {
    if (PS3_INTERNAL_FILES.has(candidate.name.toLowerCase())) return "skip";
    if (ext === ".iso") {
      const target = await resolveSniffTarget(candidate.fullPath);
      if (!target) return "ok";
      const detected = await sniffDiscImage(target);
      if (detected === "ps3" || detected === "unknown") return "ok";
      return "wrong-platform";
    }
    return ext === ".pkg" || ext === ".elf" || ext === ".self" ? "ok" : "skip";
  }

  if (system === "psp") return "ok";

  if (system === "dolphin") {
    if (ext === ".wad" || ext === ".wbfs") return "ok";
    const target = await resolveSniffTarget(candidate.fullPath);
    if (!target) return "ok";
    const detected = await sniffDiscImage(target);
    if (detected === "unknown") return "ok";
    return detected === "gamecube" || detected === "wii"
      ? "ok"
      : "wrong-platform";
  }

  if (!SNIFFABLE_EXTS.has(ext)) return "ok";
  const target = await resolveSniffTarget(candidate.fullPath);
  if (!target) return "ok";
  const detected = await sniffDiscImage(target);
  if (detected === "unknown") return "ok";
  return detected === system ? "ok" : "wrong-platform";
};

export interface GameGroup {
  primary: Candidate;
  sidecars: Candidate[];
}
