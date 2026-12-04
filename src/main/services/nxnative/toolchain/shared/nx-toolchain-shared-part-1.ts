import fs from "node:fs";
import { execFileSync } from "node:child_process";
import type { NxDependencyCategory } from "@types";
import { NxPathsService } from "../../nx-paths";

export interface DependencyDef {
  id: string;
  name: string;
  category: NxDependencyCategory;
  isProtected: boolean;
  downloadSizeBadge: string;
  installedSizeBadge: string;
  recommendation?: string;
  installCommand: string;
  repairCommand: string;
  uninstallCommand?: string;
  check: () => { isAvailable: boolean; details: string };
}

export function quickCmd(cmd: string, args: string[]): { ok: boolean; out: string } {
  try {
    const out = execFileSync(cmd, args, {
      encoding: "utf8",
      timeout: 3000,
      env: { ...process.env, PATH: NxPathsService.getAugmentedPath() },
    }).trim();
    return { ok: true, out };
  } catch {
    return { ok: false, out: "" };
  }
}

export function findBin(candidates: string[]): string | null {
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}
