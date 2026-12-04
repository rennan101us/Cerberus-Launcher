import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface PrefixSnapshot {
  name: string;
  fullPath: string;
  createdAt: number;
}

const SNAPSHOTS_DIR_NAME = ".cerberus-snapshots";
const TEMPLATES_DIR_NAME = ".cerberus-prefix-templates";

export class ApfsPrefixManager {
  public static getSnapshotsRoot(prefixDir: string): string {
    return path.join(
      path.dirname(prefixDir),
      SNAPSHOTS_DIR_NAME,
      path.basename(prefixDir)
    );
  }

  public static getTemplateDir(bottlesRoot: string, runtimeId: string): string {
    const safeRuntime = runtimeId.replace(/[^a-zA-Z0-9._-]/g, "_");
    return path.join(bottlesRoot, TEMPLATES_DIR_NAME, safeRuntime);
  }

  public static async hasCompleteTemplate(
    bottlesRoot: string,
    runtimeId: string
  ): Promise<boolean> {
    const templateDir = this.getTemplateDir(bottlesRoot, runtimeId);
    try {
      await fs.access(path.join(templateDir, ".complete"));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Builds and caches a clean prefix template under an atomic directory lock,
   * then clones it with APFS CoW (`cp -cR`) in ~1 second for subsequent prefixes.
   */
  public static async ensurePrefixTemplate(
    bottlesRoot: string,
    runtimeId: string,
    buildTemplateFn: (stagingDir: string) => Promise<void>
  ): Promise<{ templateDir: string; created: boolean }> {
    const templateDir = this.getTemplateDir(bottlesRoot, runtimeId);
    const templatesRoot = path.dirname(templateDir);
    await fs.mkdir(templatesRoot, { recursive: true });

    if (await this.hasCompleteTemplate(bottlesRoot, runtimeId)) {
      return { templateDir, created: false };
    }

    const lockDir = `${templateDir}.lock`;
    let acquired = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        await fs.mkdir(lockDir);
        acquired = true;
        break;
      } catch {
        if (await this.hasCompleteTemplate(bottlesRoot, runtimeId)) {
          return { templateDir, created: false };
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    if (!acquired) {
      throw new Error(`Timed out waiting for prefix template lock: ${lockDir}`);
    }

    const stagingDir = `${templateDir}.tmp-${Date.now()}`;
    try {
      if (await this.hasCompleteTemplate(bottlesRoot, runtimeId)) {
        return { templateDir, created: false };
      }
      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      await fs.mkdir(stagingDir, { recursive: true });
      await buildTemplateFn(stagingDir);
      await fs.writeFile(
        path.join(stagingDir, ".complete"),
        JSON.stringify({ runtimeId, createdAt: Date.now() }),
        "utf8"
      );
      await fs
        .rm(templateDir, { recursive: true, force: true })
        .catch(() => {});
      await fs.rename(stagingDir, templateDir);
      return { templateDir, created: true };
    } catch (err) {
      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      throw err;
    } finally {
      await fs.rm(lockDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  /**
   * Clones a cached prefix template into `targetPrefixDir` using APFS CoW (~1s, ~2MB).
   */
  public static async cloneFromTemplate(
    bottlesRoot: string,
    runtimeId: string,
    targetPrefixDir: string
  ): Promise<{ usedCoW: boolean; fromTemplate: boolean }> {
    const complete = await this.hasCompleteTemplate(bottlesRoot, runtimeId);
    if (!complete) {
      return { usedCoW: false, fromTemplate: false };
    }
    const templateDir = this.getTemplateDir(bottlesRoot, runtimeId);
    const { usedCoW } = await this.cloneDirectoryCoW(
      templateDir,
      targetPrefixDir
    );
    await fs
      .rm(path.join(targetPrefixDir, ".complete"), { force: true })
      .catch(() => {});
    return { usedCoW, fromTemplate: true };
  }

  /**
   * Instant APFS Copy-on-Write clone on macOS (`cp -cR`), falling back to `fs.cp` on other platforms/filesystems.
   */
  public static async cloneDirectoryCoW(
    sourceDir: string,
    targetDir: string
  ): Promise<{ usedCoW: boolean }> {
    await fs.mkdir(path.dirname(targetDir), { recursive: true });
    if (process.platform === "darwin") {
      try {
        await execFileAsync("/bin/cp", ["-cR", sourceDir, targetDir]);
        return { usedCoW: true };
      } catch {
        // Fallback when crossing filesystems or non-APFS external drives
      }
    }
    await fs.cp(sourceDir, targetDir, { recursive: true });
    return { usedCoW: false };
  }

  public static async createSnapshot(
    prefixDir: string,
    label = "manual"
  ): Promise<PrefixSnapshot> {
    const root = this.getSnapshotsRoot(prefixDir);
    await fs.mkdir(root, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_");
    const name = `${stamp}_${safeLabel}`;
    const fullPath = path.join(root, name);

    await this.cloneDirectoryCoW(prefixDir, fullPath);
    return { name, fullPath, createdAt: Date.now() };
  }

  public static async listSnapshots(
    prefixDir: string
  ): Promise<PrefixSnapshot[]> {
    const root = this.getSnapshotsRoot(prefixDir);
    try {
      const entries = await fs.readdir(root, { withFileTypes: true });
      const results: PrefixSnapshot[] = [];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const fullPath = path.join(root, entry.name);
        const stat = await fs.stat(fullPath);
        results.push({
          name: entry.name,
          fullPath,
          createdAt: stat.mtimeMs,
        });
      }
      return results.sort((a, b) => b.createdAt - a.createdAt);
    } catch {
      return [];
    }
  }

  public static async pruneSnapshots(
    prefixDir: string,
    keepCount = 2
  ): Promise<number> {
    const snapshots = await this.listSnapshots(prefixDir);
    const toRemove = snapshots.slice(Math.max(0, keepCount));
    for (const snap of toRemove) {
      await fs.rm(snap.fullPath, { recursive: true, force: true });
    }
    return toRemove.length;
  }

  public static async ensureDailySnapshot(
    prefixDir: string,
    keepCount = 2
  ): Promise<PrefixSnapshot | null> {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const existing = await this.listSnapshots(prefixDir);
    if (
      existing.some(
        (s) => s.name.startsWith(todayPrefix) && s.name.endsWith("_auto")
      )
    ) {
      return null;
    }
    const created = await this.createSnapshot(prefixDir, "auto");
    await this.pruneSnapshots(prefixDir, keepCount);
    return created;
  }

  public static async restoreSnapshot(
    prefixDir: string,
    snapshotName: string
  ): Promise<void> {
    const root = this.getSnapshotsRoot(prefixDir);
    const snapshotPath = path.join(root, snapshotName);
    await fs.access(snapshotPath);

    const backupTemp = `${prefixDir}.restore-prev-${Date.now()}`;
    await fs.rename(prefixDir, backupTemp);
    try {
      await this.cloneDirectoryCoW(snapshotPath, prefixDir);
      await fs.rm(backupTemp, { recursive: true, force: true });
    } catch (err) {
      await fs.rm(prefixDir, { recursive: true, force: true }).catch(() => {});
      await fs.rename(backupTemp, prefixDir);
      throw err;
    }
  }
}
