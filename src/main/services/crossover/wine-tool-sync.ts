import fs from "node:fs";
import path from "node:path";

export interface SyncToolsResult {
  syncedFiles: string[];
  aliasesCreated: string[];
}

/**
 * Files that belong exclusively to Inno Setup's wizard and internal UI.
 * These MUST NEVER be copied or touched to prevent race conditions and "Cannot Import dll" errors.
 */
const EXCLUDED_WIZARD_FILES = new Set([
  "idp.dll",
  "botva2.dll",
  "bass.dll",
  "callbackctrl.dll",
  "innocallback.dll",
  "wintb.dll",
  "isdone.dll",
  "setup.tmp",
  "setup.exe",
]);

const ALIAS_RULES: Array<{
  targetAlias: string;
  sourceCandidates: string[];
}> = [
  {
    targetAlias: "srep.exe",
    sourceCandidates: ["cls-srep_x86.exe", "cls-srep_x64.exe", "srep64.exe"],
  },
  {
    targetAlias: "srep64.exe",
    sourceCandidates: ["cls-srep_x64.exe", "cls-srep_x86.exe", "srep.exe"],
  },
  {
    targetAlias: "magic2.exe",
    sourceCandidates: ["cls-magic2_x86.exe", "cls-magic2_x64.exe"],
  },
  {
    targetAlias: "magic.exe",
    sourceCandidates: [
      "cls-magic2_x86.exe",
      "cls-magic2_x64.exe",
      "magic2.exe",
    ],
  },
  {
    targetAlias: "magic2_64.exe",
    sourceCandidates: ["cls-magic2_x64.exe", "cls-magic2_x86.exe"],
  },
  {
    targetAlias: "magic2l.exe",
    sourceCandidates: ["cls-magic2l_x86.exe", "cls-magic2l_x64.exe"],
  },
  {
    targetAlias: "magicl.exe",
    sourceCandidates: ["cls-magic2l_x86.exe", "cls-magic2l_x64.exe"],
  },
  {
    targetAlias: "lollypop.exe",
    sourceCandidates: ["cls-lollypop_x86.exe", "cls-lollypop_x64.exe"],
  },
  {
    targetAlias: "lollypop2.exe",
    sourceCandidates: [
      "cls-lollypop_x86.exe",
      "cls-lollypop_x64.exe",
      "lollypop.exe",
    ],
  },
  {
    targetAlias: "rz.exe",
    sourceCandidates: ["rz-1.03.7-stdio.exe", "rzw.exe"],
  },
  {
    targetAlias: "precomp.exe",
    sourceCandidates: [
      "precomp043.exe",
      "cls-precomp_x86.exe",
      "cls-precomp_x64.exe",
    ],
  },
];

/**
 * Scans directories for decompression tool binaries (.exe, .dll) and configuration files.
 * Ignores Inno Setup internal UI plugins (idp.dll, botva2.dll, etc.) and incomplete/empty files.
 */
export function scanSourceTools(sourceDirs: string[]): Map<string, string> {
  const tools = new Map<string, string>();
  for (const dir of sourceDirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const lower = entry.name.toLowerCase();
        if (EXCLUDED_WIZARD_FILES.has(lower)) continue;

        const isExtractorBin =
          lower.endsWith(".exe") ||
          lower.endsWith(".dll") ||
          lower === "arc.ini" ||
          lower === "cls.ini" ||
          lower === "records.inf";

        if (!isExtractorBin) continue;

        const fullPath = path.join(dir, entry.name);
        try {
          const stat = fs.statSync(fullPath);
          if (
            stat.size < 1024 &&
            !lower.endsWith(".ini") &&
            !lower.endsWith(".inf")
          ) {
            continue; // Skip zero-byte or half-written temporary files
          }
          if (!tools.has(lower)) {
            tools.set(lower, fullPath);
          }
        } catch {
          // ignore
        }
      }
    } catch {
      // Ignore unreadable dirs
    }
  }
  return tools;
}

/**
 * Copies a single tool or alias to a target directory, making it executable.
 */
function copyFileToTarget(srcPath: string, destPath: string): boolean {
  try {
    if (path.resolve(srcPath) === path.resolve(destPath)) return false;

    const srcStat = fs.statSync(srcPath);
    if (srcStat.size < 1024 && !srcPath.toLowerCase().endsWith(".ini")) {
      return false; // Never copy 0-byte or corrupt files
    }

    if (fs.existsSync(destPath)) {
      const dstStat = fs.statSync(destPath);
      if (srcStat.size === dstStat.size && dstStat.size > 0) {
        return false;
      }
    }

    fs.copyFileSync(srcPath, destPath);
    const lower = path.basename(destPath).toLowerCase();
    if (lower.endsWith(".exe") || lower.endsWith(".dll")) {
      try {
        fs.chmodSync(destPath, 0o755);
      } catch {
        // Non-fatal chmod
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Synchronizes decompression tools (.exe, .dll, arc.ini, cls.ini) to C:\windows\system32.
 * Automatically generates alias executables (e.g. srep.exe from cls-srep_x86.exe).
 */
export function syncExtractorTools(
  sourceDirs: string[],
  targetDirs: string[]
): SyncToolsResult {
  const tools = scanSourceTools(sourceDirs);
  const syncedFiles: string[] = [];
  const aliasesCreated: string[] = [];

  const validTargets = targetDirs.filter(Boolean);
  if (validTargets.length === 0 || tools.size === 0) {
    return { syncedFiles, aliasesCreated };
  }

  for (const targetDir of validTargets) {
    try {
      fs.mkdirSync(targetDir, { recursive: true });
    } catch {
      continue;
    }

    // 1. Copy discovered decompression tools
    for (const srcPath of tools.values()) {
      const destPath = path.join(targetDir, path.basename(srcPath));
      if (copyFileToTarget(srcPath, destPath)) {
        syncedFiles.push(destPath);
      }
    }

    // 2. Generate alias executables
    for (const rule of ALIAS_RULES) {
      const destAliasPath = path.join(targetDir, rule.targetAlias);
      if (fs.existsSync(destAliasPath)) continue;

      let candidatePath: string | null = null;
      for (const cand of rule.sourceCandidates) {
        const found = tools.get(cand.toLowerCase());
        if (found && fs.existsSync(found)) {
          candidatePath = found;
          break;
        }
        const localCand = path.join(targetDir, cand);
        if (fs.existsSync(localCand)) {
          candidatePath = localCand;
          break;
        }
      }

      if (candidatePath && copyFileToTarget(candidatePath, destAliasPath)) {
        aliasesCreated.push(destAliasPath);
        tools.set(rule.targetAlias.toLowerCase(), destAliasPath);
      }
    }
  }

  return { syncedFiles, aliasesCreated };
}

/**
 * Returns the tool destination directory inside a Wine bottle (strictly C:\windows\system32).
 * Never targets _fg_inst or user source directories.
 */
export function getBottleToolTargetDirs(bottleDir: string): string[] {
  const driveC = path.join(bottleDir, "drive_c");
  return [path.join(driveC, "windows", "system32")];
}
