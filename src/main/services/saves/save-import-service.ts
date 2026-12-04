import fs from "node:fs/promises";
import path from "node:path";

export interface SaveImportPreview {
  sourcePath: string;
  targetPath: string;
  detectedFormat: "ryujinx" | "generic";
  fileCount: number;
  blockedByCloudSync: boolean;
  blockReason?: string;
}

export interface SaveImportResult {
  ok: boolean;
  backupPath?: string;
  error?: string;
}

async function countFiles(dir: string): Promise<number> {
  let count = 0;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += await countFiles(full);
    else if (entry.isFile()) count += 1;
  }
  return count;
}

export class SaveImportService {
  public static detectFormat(sourcePath: string): "ryujinx" | "generic" {
    const normalized = sourcePath.replace(/\\/g, "/").toLowerCase();
    if (normalized.includes("/bis/user/save/")) return "ryujinx";
    return "generic";
  }

  public static async previewImport(params: {
    sourcePath: string;
    targetPath: string;
    cloudSyncEnabled: boolean;
  }): Promise<SaveImportPreview> {
    const fileCount = await countFiles(params.sourcePath);
    const detectedFormat = this.detectFormat(params.sourcePath);
    const blockedByCloudSync = params.cloudSyncEnabled;

    return {
      sourcePath: params.sourcePath,
      targetPath: params.targetPath,
      detectedFormat,
      fileCount,
      blockedByCloudSync,
      blockReason: blockedByCloudSync
        ? "Desative o Cloud Sync antes de importar ou restaurar um save manualmente."
        : undefined,
    };
  }

  public static async executeImport(params: {
    sourcePath: string;
    targetPath: string;
    backupRoot: string;
    cloudSyncEnabled: boolean;
  }): Promise<SaveImportResult> {
    if (params.cloudSyncEnabled) {
      return {
        ok: false,
        error: "Cloud Sync ativo. Desative antes de importar o save.",
      };
    }

    let backupPath: string | undefined;
    try {
      await fs.access(params.targetPath);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      backupPath = path.join(params.backupRoot, `backup_${stamp}`);
      await fs.mkdir(backupPath, { recursive: true });
      await fs.cp(params.targetPath, backupPath, { recursive: true });
    } catch {
      // Target does not exist yet; no prior save to back up
    }

    await fs.mkdir(params.targetPath, { recursive: true });
    await fs.cp(params.sourcePath, params.targetPath, {
      recursive: true,
      force: true,
    });

    return { ok: true, backupPath };
  }
}
