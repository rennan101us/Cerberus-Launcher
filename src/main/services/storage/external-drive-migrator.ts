import fs from "node:fs/promises";
import path from "node:path";

export interface MigrationProgress {
  copiedBytes: number;
  totalBytes: number;
  copiedFiles: number;
  totalFiles: number;
  percent: number;
}

export interface MigrationResult {
  ok: boolean;
  verifiedFiles: number;
  verifiedBytes: number;
  cancelled?: boolean;
  error?: string;
}

async function scanTree(dir: string): Promise<{ files: Array<{ rel: string; size: number }>; totalBytes: number }> {
  const files: Array<{ rel: string; size: number }> = [];
  let totalBytes = 0;

  async function walk(current: string, base: string) {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      const rel = path.relative(base, full);
      if (entry.isDirectory()) {
        await walk(full, base);
      } else if (entry.isFile()) {
        const stat = await fs.stat(full);
        files.push({ rel, size: stat.size });
        totalBytes += stat.size;
      }
    }
  }

  await walk(dir, dir);
  return { files, totalBytes };
}

export class ExternalDriveMigrator {
  /**
   * Checks if a drive/path is currently mounted without ever creating ghost folders.
   */
  public static async isVolumeAvailable(targetPath: string): Promise<boolean> {
    try {
      const root = targetPath.startsWith("/Volumes/")
        ? targetPath.split("/").slice(0, 3).join("/")
        : path.parse(targetPath).root;
      await fs.access(root);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Copies sourceDir -> targetDir with progress & cancellation, verifies every file's size,
   * and only removes sourceDir after verification succeeds.
   */
  public static async migrateDirectoryAtomic(
    sourceDir: string,
    targetDir: string,
    options?: {
      onProgress?: (progress: MigrationProgress) => void;
      signal?: AbortSignal;
    }
  ): Promise<MigrationResult> {
    if (!(await this.isVolumeAvailable(targetDir))) {
      return {
        ok: false,
        verifiedFiles: 0,
        verifiedBytes: 0,
        error: "Unidade de destino desconectada ou indisponível.",
      };
    }

    const { files, totalBytes } = await scanTree(sourceDir);
    const stagingDir = `${targetDir}.cerberus-staging-${Date.now()}`;
    await fs.mkdir(stagingDir, { recursive: true });

    let copiedBytes = 0;
    let copiedFiles = 0;

    try {
      for (const file of files) {
        if (options?.signal?.aborted) {
          await fs.rm(stagingDir, { recursive: true, force: true });
          return { ok: false, verifiedFiles: 0, verifiedBytes: 0, cancelled: true };
        }
        const src = path.join(sourceDir, file.rel);
        const dst = path.join(stagingDir, file.rel);
        await fs.mkdir(path.dirname(dst), { recursive: true });
        await fs.copyFile(src, dst);
        const dstStat = await fs.stat(dst);
        if (dstStat.size !== file.size) {
          throw new Error(`Falha de verificação em ${file.rel}`);
        }
        copiedBytes += file.size;
        copiedFiles += 1;
        options?.onProgress?.({
          copiedBytes,
          totalBytes,
          copiedFiles,
          totalFiles: files.length,
          percent: totalBytes > 0 ? Math.round((copiedBytes / totalBytes) * 100) : 100,
        });
      }

      await fs.rm(targetDir, { recursive: true, force: true }).catch(() => {});
      await fs.rename(stagingDir, targetDir);
      await fs.rm(sourceDir, { recursive: true, force: true });

      return { ok: true, verifiedFiles: copiedFiles, verifiedBytes: copiedBytes };
    } catch (err) {
      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      return {
        ok: false,
        verifiedFiles: 0,
        verifiedBytes: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
