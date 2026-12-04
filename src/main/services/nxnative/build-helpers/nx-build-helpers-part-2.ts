import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { sanitizeOutputAppName, resolveBaseTidPrefix, extractFilenameTitleId, isSwitchRomFile, linkFileIntoInputDir } from "./nx-build-helpers-part-1.js";
import type { StagingWorkspaceResult } from "./nx-build-helpers-part-1.js";

export function prepareStagingWorkspace(options: {
  stagingDir: string;
  gameTitle: string;
  titleId?: string | null;
  sourcePath: string;
  sourceFiles?: string[];
}): StagingWorkspaceResult {
  const safeName = sanitizeOutputAppName(options.gameTitle);
  const cleanTid = options.titleId?.trim().toUpperCase() || null;
  const gameStagingDir = path.join(path.resolve(options.stagingDir), safeName);
  const inputDir = path.join(gameStagingDir, "input");
  const workDir = path.join(gameStagingDir, `${cleanTid || "game"}_build`);
  const tempDir = path.join(path.resolve(options.stagingDir), ".tmp");

  fs.mkdirSync(inputDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });

  // Clean previous input symlinks so switching ROM versions never leaves stale symlinks behind
  for (const existing of fs.readdirSync(inputDir)) {
    const full = path.join(inputDir, existing);
    try {
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink() || st.isFile()) {
        fs.unlinkSync(full);
      }
    } catch {
      // ignore
    }
  }

  const resolvedSource = path.resolve(options.sourcePath);
  const isDir =
    fs.existsSync(resolvedSource) && fs.statSync(resolvedSource).isDirectory();
  const isDumpOrNup =
    resolvedSource.toLowerCase().endsWith(".nup") ||
    (isDir &&
      (fs.existsSync(path.join(resolvedSource, "base", "exefs", "main.npdm")) ||
        fs.existsSync(path.join(resolvedSource, "exefs", "main.npdm"))));

  const candidatesToLink: string[] = [];

  if (options.sourceFiles && options.sourceFiles.length > 0) {
    for (const f of options.sourceFiles) {
      if (fs.existsSync(f) && !fs.statSync(f).isDirectory()) {
        candidatesToLink.push(f);
      }
    }
  } else if (!isDir && fs.existsSync(resolvedSource)) {
    candidatesToLink.push(resolvedSource);
    const parentDir = path.dirname(resolvedSource);
    const tidPrefix =
      resolveBaseTidPrefix(cleanTid) ||
      resolveBaseTidPrefix(
        extractFilenameTitleId(path.basename(resolvedSource))
      );
    if (tidPrefix && fs.existsSync(parentDir)) {
      for (const entry of fs.readdirSync(parentDir)) {
        if (entry.startsWith("._")) continue;
        const full = path.join(parentDir, entry);
        if (path.resolve(full) === resolvedSource) continue;
        if (!isSwitchRomFile(full)) continue;
        const siblingTid = extractFilenameTitleId(entry);
        if (siblingTid && siblingTid.startsWith(tidPrefix)) {
          candidatesToLink.push(full);
        }
      }
    }
  } else if (isDir && !isDumpOrNup && fs.existsSync(resolvedSource)) {
    const tidPrefix = resolveBaseTidPrefix(cleanTid);
    const allRoms = fs
      .readdirSync(resolvedSource)
      .filter((e) => !e.startsWith("._"))
      .map((e) => path.join(resolvedSource, e))
      .filter((full) => {
        try {
          return !fs.statSync(full).isDirectory() && isSwitchRomFile(full);
        } catch {
          return false;
        }
      });

    if (tidPrefix) {
      const matching = allRoms.filter((full) => {
        const entryTid = extractFilenameTitleId(path.basename(full));
        return entryTid?.startsWith(tidPrefix);
      });
      candidatesToLink.push(...(matching.length > 0 ? matching : allRoms));
    } else {
      candidatesToLink.push(...allRoms);
    }
  }

  const linkedFiles: string[] = [];
  const seenResolved = new Set<string>();
  for (const file of candidatesToLink) {
    const abs = path.resolve(file);
    if (seenResolved.has(abs)) continue;
    seenResolved.add(abs);
    const linked = linkFileIntoInputDir(abs, inputDir);
    if (linked) linkedFiles.push(linked);
  }

  // If dump folder or no individual files were linked, fall back directly to sourcePath
  if (
    linkedFiles.length === 0 &&
    isDir &&
    !isDumpOrNup &&
    fs.existsSync(resolvedSource)
  ) {
    // Empty dir fallback
  }

  const cleanup = () => {
    for (const linked of linkedFiles) {
      try {
        if (fs.lstatSync(linked).isSymbolicLink()) {
          fs.unlinkSync(linked);
        }
      } catch {
        // ignore
      }
    }
  };

  return {
    gameStagingDir,
    inputDir: linkedFiles.length > 0 ? inputDir : resolvedSource,
    workDir,
    tempDir,
    isDumpOrNup,
    linkedFiles,
    cleanup,
  };
}

export function getCurrentShaderChain(nxnativeDir: string): string | null {
  const headerPath = path.join(nxnativeDir, "dm", "gfx", "nvn", "dmsh_chain.h");
  if (!fs.existsSync(headerPath)) return null;
  try {
    const content = fs.readFileSync(headerPath, "utf8");
    const m = /#define\s+DMSH_CHAIN\s+"([0-9a-fA-F]+)"/.exec(content);
    return m ? `b-${m[1].toLowerCase()}` : null;
  } catch {
    return null;
  }
}

export function sanitizeFrameworkArtifacts(frameworkPath: string): void {
  if (!fs.existsSync(frameworkPath)) return;
  const walkAndRemoveAppleDouble = (dir: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.name.startsWith("._")) {
        fs.rmSync(full, { recursive: true, force: true });
        continue;
      }
      if (entry.isDirectory()) {
        walkAndRemoveAppleDouble(full);
      }
    }
  };
  walkAndRemoveAppleDouble(frameworkPath);

  if (process.platform === "darwin") {
    try {
      execFileSync("/usr/bin/xattr", ["-cr", frameworkPath], {
        timeout: 5000,
        stdio: "ignore",
      });
    } catch {
      // Best effort
    }
  }
}

export interface FrameworkValidationResult {
  valid: boolean;
  reason?: string;
  chain?: string;
}
