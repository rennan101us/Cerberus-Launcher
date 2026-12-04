import fs from "node:fs";
import path from "node:path";

export const RECLAIMABLE_BUILD_ENTRIES = new Set([
  "extract",
  "exefs",
  "shader",
  "pso",
  "xcode",
  "xcode-derived-data",
  "ipa",
  "tools",
  "tmp",
  "aoc",
  "font",
]);

export function isReclaimableBuildItem(entryName: string): boolean {
  let base = entryName;
  for (const suffix of [".key", ".partial"]) {
    if (base.endsWith(suffix)) base = base.slice(0, -suffix.length);
  }
  return (
    RECLAIMABLE_BUILD_ENTRIES.has(base) ||
    base.startsWith("patched_") ||
    base.startsWith("nro_") ||
    base.endsWith("_build")
  );
}

export function getFolderSizeBytes(target: string): number {
  if (!fs.existsSync(target)) return 0;
  try {
    const stat = fs.statSync(target);
    if (!stat.isDirectory()) return stat.size;
    let sum = 0;
    for (const entry of fs.readdirSync(target)) {
      sum += getFolderSizeBytes(path.join(target, entry));
    }
    return sum;
  } catch {
    return 0;
  }
}
