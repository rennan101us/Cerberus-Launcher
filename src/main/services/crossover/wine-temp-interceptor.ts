import fs from "node:fs";
import path from "node:path";
import { SAFE_ARC_INI, SAFE_CLS_INI } from "./wine-safe-configs.js";
import {
  getBottleToolTargetDirs,
  syncExtractorTools,
} from "./wine-tool-sync.js";

export { SAFE_ARC_INI, SAFE_CLS_INI };

/**
 * Patches a single directory (such as %TEMP%\\is-*.tmp) with safe cls.ini and arc.ini.
 */
export function patchSingleDir(dir: string): boolean {
  if (!fs.existsSync(dir)) return false;
  let applied = false;

  const clsPath = path.join(dir, "cls.ini");
  const arcPath = path.join(dir, "arc.ini");

  try {
    if (!fs.existsSync(clsPath)) {
      fs.writeFileSync(clsPath, SAFE_CLS_INI, "utf8");
      applied = true;
    } else {
      const content = fs.readFileSync(clsPath, "utf8");
      const patched = content
        .replace(/Threads\s*=\s*[^\r\n]+/gi, "Threads=1")
        .replace(/MaxThreadsUsage\s*=\s*[^\r\n]+/gi, "MaxThreadsUsage=25%")
        .replace(/MaxMemoryUsage\s*=\s*[^\r\n]+/gi, "MaxMemoryUsage=512m")
        .replace(/Memory\s*=\s*[^\r\n]+/gi, "Memory=512m");
      if (patched !== content) {
        fs.writeFileSync(clsPath, patched, "utf8");
        applied = true;
      }
    }
  } catch {
    // Non-fatal
  }

  try {
    if (!fs.existsSync(arcPath)) {
      fs.writeFileSync(arcPath, SAFE_ARC_INI, "utf8");
      applied = true;
    } else {
      const content = fs.readFileSync(arcPath, "utf8");
      const patched = content
        .replace(/:t\d+p?/gi, ":t1")
        .replace(/-t\d+p?/gi, "-t1")
        .replace(/-t\s+\d+/gi, "-t 1")
        .replace(/-threads[= ]\d+/gi, "-threads=1")
        .replace(/-j\s*(?:\d+|fgrplc)/gi, "-j 1")
        .replace(/\bfgrplc\b/gi, "1")
        .replace(/-m\d+[a-z]*/gi, "-m512m");
      if (patched !== content) {
        fs.writeFileSync(arcPath, patched, "utf8");
        applied = true;
      }
    }
  } catch {
    // Non-fatal
  }

  return applied;
}

/**
 * Finds all potential Windows Temp folders in a Wine bottle.
 */
function resolveBottleTempDirs(
  bottleDir: string,
  extraDirs: string[] = []
): string[] {
  const dirs = new Set<string>();
  const driveC = path.join(bottleDir, "drive_c");

  dirs.add(path.join(driveC, "windows", "temp"));
  const shortLink = path.join(driveC, "_fg_inst");
  if (fs.existsSync(shortLink)) dirs.add(shortLink);

  const usersDir = path.join(driveC, "users");
  if (fs.existsSync(usersDir)) {
    try {
      for (const u of fs.readdirSync(usersDir, { withFileTypes: true })) {
        if (!u.isDirectory()) continue;
        dirs.add(path.join(usersDir, u.name, "AppData", "Local", "Temp"));
        dirs.add(path.join(usersDir, u.name, "Temp"));
      }
    } catch {
      // ignore
    }
  }

  for (const extra of extraDirs) {
    if (extra && fs.existsSync(extra)) dirs.add(extra);
  }

  return Array.from(dirs);
}

export interface TempInterceptorHandle {
  stop: () => void;
  interceptedCount: () => number;
}

/**
 * Actively monitors and intercepts Inno Setup temporary folders (`is-*.tmp`)
 * during repack installation, continuously ensuring `arc.ini` and `cls.ini`
 * remain thread-capped to 1 thread and 512MB RAM on Apple Silicon, and
 * propagating all extractor tools and alias binaries (.exe/.dll) to C:\windows\system32.
 */
export function startRepackTempInterceptor(
  bottleDir: string,
  installerDir?: string
): TempInterceptorHandle {
  const candidateDirs = resolveBottleTempDirs(
    bottleDir,
    installerDir ? [installerDir] : []
  );
  const bottleTargetDirs = getBottleToolTargetDirs(bottleDir);

  for (const dir of candidateDirs) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      patchSingleDir(dir);
    } catch {
      // ignore
    }
  }

  if (installerDir) {
    syncExtractorTools([installerDir], bottleTargetDirs);
  }

  let stopped = false;
  let intercepted = 0;
  const patchedSubdirs = new Set<string>();

  const scanAndPatch = () => {
    if (stopped) return;
    const detectedTmpDirs: string[] = [];

    for (const parent of candidateDirs) {
      if (!fs.existsSync(parent)) continue;
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(parent, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (!/^is-.*\.tmp$/i.test(entry.name)) continue;

        const subDir = path.join(parent, entry.name);
        detectedTmpDirs.push(subDir);
        const wasPatched = patchSingleDir(subDir);

        if (wasPatched && !patchedSubdirs.has(subDir)) {
          patchedSubdirs.add(subDir);
          intercepted++;
          void import("../app-log-hub.js")
            .then(({ AppLogHub }) => {
              AppLogHub.info(
                "crossover",
                `[FitGirl Auto-Fix] Descompressão protegida (1 thread / 512MB) no diretório temporário: ${entry.name}`
              );
            })
            .catch(() => {});
        }
      }
    }

    if (detectedTmpDirs.length > 0) {
      const allSources = [
        ...detectedTmpDirs,
        ...(installerDir ? [installerDir] : []),
      ];
      // Propagate tools exclusively to system32; never write into active Inno temp dirs
      const syncResult = syncExtractorTools(allSources, bottleTargetDirs);

      if (syncResult.aliasesCreated.length > 0) {
        void import("../logger.js")
          .then(({ logger }) => {
            logger.info(
              `[FitGirl Interceptor] Aliases de descompressão criados: ${syncResult.aliasesCreated.map((p) => path.basename(p)).join(", ")}`
            );
          })
          .catch(() => {});
      }
    }
  };

  scanAndPatch();
  const timer = setInterval(scanAndPatch, 120);

  const watchers: fs.FSWatcher[] = [];
  for (const parent of candidateDirs) {
    try {
      if (fs.existsSync(parent)) {
        const watcher = fs.watch(parent, () => {
          scanAndPatch();
        });
        watchers.push(watcher);
      }
    } catch {
      // Ignore watch failure
    }
  }

  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
      for (const w of watchers) {
        try {
          w.close();
        } catch {
          // ignore
        }
      }
    },
    interceptedCount: () => intercepted,
  };
}
