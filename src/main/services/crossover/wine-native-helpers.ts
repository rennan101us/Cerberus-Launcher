import fs from "node:fs";
import path from "node:path";

export function listFitGirlBinArchives(sourceDir: string): string[] {
  try {
    return fs
      .readdirSync(sourceDir)
      .filter((name) =>
        /^(?:fg-.*\.bin|data[-_0-9a-z]*\.doi|data[-_0-9a-z]*\.bin|.*\.doi)$/i.test(
          name
        )
      )
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((name) => path.join(sourceDir, name));
  } catch {
    return [];
  }
}

export function sanitizeFitGirlDestName(rawName: string): string {
  const cleaned = rawName
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/[<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "FitGirlGame";
}

export function patchIniPlaceholders(
  tmpDir: string,
  sourceDirWin: string,
  tmpDirWin: string
): number {
  let patchedCount = 0;
  let entries: string[] = [];
  try {
    entries = fs.readdirSync(tmpDir);
  } catch {
    return 0;
  }

  for (const name of entries) {
    const lowerName = name.toLowerCase();
    if (!lowerName.endsWith(".ini")) continue;
    const filePath = path.join(tmpDir, name);
    try {
      const content = fs.readFileSync(filePath, "utf8");
      let updated = content
        .replace(/\{src\}/gi, sourceDirWin)
        .replace(/\{tmp\}/gi, tmpDirWin)
        .replace(/\{app\}/gi, tmpDirWin)
        .replace(/\bfgrplc\b/gi, "2");

      if (lowerName === "cls.ini") {
        updated = updated
          .replace(/Threads\s*=\s*[^\r\n]+/gi, "Threads=2")
          .replace(/MaxThreadsUsage\s*=\s*[^\r\n]+/gi, "MaxThreadsUsage=50%")
          .replace(/MaxMemoryUsage\s*=\s*[^\r\n]+/gi, "MaxMemoryUsage=512m")
          .replace(/Memory\s*=\s*[^\r\n]+/gi, "Memory=512m");
      } else if (lowerName === "arc.ini") {
        updated = updated
          .replace(/:t\d+p?/gi, ":t2")
          .replace(/-t\d+p?/gi, "-t2")
          .replace(/-t\s+\d+/gi, "-t 2")
          .replace(/-threads[= ]\d+/gi, "-threads=2")
          .replace(/-j\s*\d+/gi, "-j 2");
      }

      if (updated !== content) {
        fs.writeFileSync(filePath, updated, "utf8");
        patchedCount += 1;
      }
    } catch {
      // ignore non-UTF8 or unwritable files
    }
  }
  return patchedCount;
}

/**
 * Detects FitGirl post-extraction recompression scripts (`work/work/build*.bat` and `w*.bat`),
 * replaces `fitgirl2-path` placeholders with the target Windows path, and returns scripts in
 * safe execution order (`build*.bat` first, then `w*.bat`).
 */
export function prepareFitGirlPostExtractScripts(
  destDir: string,
  destDirWin: string
): { workRootDir: string; scriptsWin: string[] } | null {
  const workRootDir = path.join(destDir, "work");
  const innerWorkDir = path.join(workRootDir, "work");
  if (!fs.existsSync(innerWorkDir)) return null;

  let entries: string[] = [];
  try {
    entries = fs.readdirSync(innerWorkDir);
  } catch {
    return null;
  }

  const buildBats = entries
    .filter((n) => /^build\d+\.bat$/i.test(n))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const waitBats = entries
    .filter((n) => /^w\d+\.bat$/i.test(n))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const orderedBats = [...buildBats, ...waitBats];
  if (orderedBats.length === 0) return null;

  const replacementRoot = `${destDirWin}\\work`;
  for (const name of entries) {
    if (!/\.(bat|txt|cmd)$/i.test(name)) continue;
    const filePath = path.join(innerWorkDir, name);
    try {
      const content = fs.readFileSync(filePath, "utf8");
      if (/fitgirl2-path/i.test(content)) {
        fs.writeFileSync(
          filePath,
          content.replace(/fitgirl2-path/gi, replacementRoot),
          "utf8"
        );
      }
    } catch {
      // ignore non-UTF8 or unwritable files
    }
  }

  return {
    workRootDir,
    scriptsWin: orderedBats.map((name) => `${replacementRoot}\\work\\${name}`),
  };
}

/**
 * Patches CLS helper binaries (`cls-*_x64.exe` / `cls-*_x86.exe`) inside `.fgtmp/tmp`
 * when their companion 32-bit `cls-*.dll` does not use the `Global\` kernel namespace.
 * Never modifies `setup.exe`.
 */
export function patchClsGlobalNamespace(tmpDir: string): number {
  let patchedCount = 0;
  let entries: string[] = [];
  try {
    entries = fs.readdirSync(tmpDir);
  } catch {
    return 0;
  }

  const globalMarker = Buffer.from("Global\\", "ascii");
  const dllNames = entries.filter((n) => /^cls-.*\.dll$/i.test(n));

  for (const dllName of dllNames) {
    const dllPath = path.join(tmpDir, dllName);
    let dllBuf: Buffer;
    try {
      dllBuf = fs.readFileSync(dllPath);
    } catch {
      continue;
    }
    if (dllBuf.includes(globalMarker)) continue;

    const stem = dllName.slice(0, -4).toLowerCase();
    const helpers = entries.filter((n) => {
      const lower = n.toLowerCase();
      return (
        lower.startsWith(stem) &&
        (lower.endsWith("_x64.exe") || lower.endsWith("_x86.exe"))
      );
    });

    for (const helperName of helpers) {
      const helperPath = path.join(tmpDir, helperName);
      try {
        const buf = fs.readFileSync(helperPath);
        let offset = 0;
        let modified = false;
        while ((offset = buf.indexOf(globalMarker, offset)) !== -1) {
          buf[offset] = 0;
          modified = true;
          offset += globalMarker.length;
        }
        if (modified) {
          fs.writeFileSync(helperPath, buf);
          patchedCount += 1;
        }
      } catch {
        // ignore
      }
    }
  }

  return patchedCount;
}
