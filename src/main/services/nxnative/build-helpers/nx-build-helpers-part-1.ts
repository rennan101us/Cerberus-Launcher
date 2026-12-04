import fs from "node:fs";
import path from "node:path";

export const SWITCH_ROM_EXTENSIONS = new Set([".nsp", ".nsz", ".xci", ".xcz", ".nup"]);

export function sanitizeOutputAppName(title: string): string {
  const replacedColons = title.replace(/[:/\\]+/g, " - ");
  let noUnsafe = "";
  for (const ch of replacedColons) {
    const code = ch.charCodeAt(0);
    if (
      code < 0x20 ||
      ch === "*" ||
      ch === "?" ||
      ch === '"' ||
      ch === "<" ||
      ch === ">" ||
      ch === "|"
    ) {
      continue;
    }
    noUnsafe += ch;
  }
  const normalized = noUnsafe.replace(/\s+/g, " ").replace(/\.+$/g, "").trim();
  return normalized || "SwitchGame";
}

export function isInvalidPortSourcePath(
  targetPath: string,
  options?: { allowIpa?: boolean }
): boolean {
  const lower = targetPath.trim().toLowerCase();
  if (!lower) return true;
  if (
    lower.endsWith(".app") ||
    lower.endsWith(".framework") ||
    lower.endsWith(".apk")
  ) {
    return true;
  }
  if (!options?.allowIpa && lower.endsWith(".ipa")) {
    return true;
  }
  return false;
}

export interface StagingWorkspaceResult {
  gameStagingDir: string;
  inputDir: string;
  workDir: string;
  tempDir: string;
  isDumpOrNup: boolean;
  linkedFiles: string[];
  cleanup: () => void;
}

export function isSwitchRomFile(filePath: string): boolean {
  return SWITCH_ROM_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

export function resolveBaseTidPrefix(titleId?: string | null): string | null {
  if (!titleId) return null;
  const clean = titleId.trim().toUpperCase();
  if (!/^[0-9A-F]{16}$/.test(clean)) return null;
  // Switch base, update, and DLC IDs share the first 12-13 hex digits.
  return clean.slice(0, 12);
}

export function extractFilenameTitleId(fileName: string): string | null {
  const bracketMatch = /\[([0-9a-fA-F]{16})\]/.exec(fileName);
  if (bracketMatch) return bracketMatch[1].toUpperCase();

  const parenMatch = /\(([0-9a-fA-F]{16})\)/.exec(fileName);
  if (parenMatch) return parenMatch[1].toUpperCase();

  const looseMatch =
    /(?:^|[^0-9A-Fa-f])((?:0100|0400)[0-9A-Fa-f]{12})(?:[^0-9A-Fa-f]|$)/.exec(
      fileName
    );
  return looseMatch ? looseMatch[1].toUpperCase() : null;
}

export function linkFileIntoInputDir(
  sourceFile: string,
  inputDir: string
): string | null {
  const dest = path.join(inputDir, path.basename(sourceFile));
  try {
    if (fs.existsSync(dest) || fs.lstatSync(dest)) {
      fs.unlinkSync(dest);
    }
  } catch {
    // dest does not exist yet
  }
  try {
    fs.symlinkSync(path.resolve(sourceFile), dest);
    return dest;
  } catch {
    return null;
  }
}
