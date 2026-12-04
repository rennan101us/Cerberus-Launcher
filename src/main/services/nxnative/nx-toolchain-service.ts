import fs from "node:fs";
import path from "node:path";
import type { NxStorageStats, NxTargetPlatform, UserPreferences } from "@types";
import { db, levelKeys } from "@main/level";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxPathsService } from "./nx-paths";
import { NxToolchainServiceLayer1 } from "./toolchain/nx-toolchain-layer-1";
import { DEPENDENCY_DEFS, isReclaimableBuildItem, getFolderSizeBytes } from "./toolchain/nx-toolchain-shared";
export * from "./toolchain/nx-toolchain-shared";

export class NxToolchainService extends NxToolchainServiceLayer1 {
  public static async installMissingDependencies(
    platform?: NxTargetPlatform
  ): Promise<{ ok: boolean; error?: string }> {
    if (this.isBusy) {
      return { ok: false, error: "Já existe uma instalação em andamento." };
    }
    const missing = platform
      ? this.getMissingForPlatform(platform, true)
      : this.checkPrerequisites(true).filter((d) => !d.isAvailable);

    if (missing.length === 0) return { ok: true };

    this.isBusy = true;
    let allOk = true;
    this.emitProgress({ action: "installAll", phase: "start" });

    try {
      const shellEnv = await this.getShellContextEnv();
      for (const item of missing) {
        const def = DEPENDENCY_DEFS.find((d) => d.id === item.id);
        if (!def) continue;
        AppLogHub.step("installer", `==> Instalando: ${def.name}`);
        this.emitProgress({
          action: "installAll",
          dependencyId: def.id,
          itemName: def.name,
          phase: "start",
        });
        const ok = await this.runShellCommand(
          def.installCommand,
          (line) => {
            AppLogHub.info("installer", line);
            this.emitProgress({
              action: "installAll",
              dependencyId: def.id,
              itemName: def.name,
              phase: "output",
              line,
            });
          },
          shellEnv
        );
        if (!ok) allOk = false;
        this.emitProgress({
          action: "installAll",
          dependencyId: def.id,
          itemName: def.name,
          phase: "item_done",
          success: ok,
        });
      }

      this.invalidateCache();
      this.emitProgress({
        action: "installAll",
        phase: "complete",
        success: allOk,
      });
      return { ok: allOk };
    } finally {
      this.isBusy = false;
    }
  }

  public static async getStorageStats(): Promise<NxStorageStats> {
    const [outputDir, stagingDir, appSupportDir, tempDir] = await Promise.all([
      NxPathsService.getOutputDirectory(),
      NxPathsService.getStagingDirectory(),
      NxPathsService.getAppSupportDirectory(),
      NxPathsService.getTempDirectory(),
    ]);

    let buildCacheBytes = 0;
    for (const dir of Array.from(new Set([stagingDir, outputDir, tempDir]))) {
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (isReclaimableBuildItem(entry)) {
          buildCacheBytes += getFolderSizeBytes(full);
        } else if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
          for (const subEntry of fs.readdirSync(full)) {
            if (isReclaimableBuildItem(subEntry)) {
              buildCacheBytes += getFolderSizeBytes(path.join(full, subEntry));
            }
          }
        }
      }
    }

    const artworkCacheBytes =
      getFolderSizeBytes(path.join(appSupportDir, "covers")) +
      getFolderSizeBytes(path.join(appSupportDir, "artwork"));

    const iCloudAvailable = NxPathsService.isICloudDriveAvailable();
    const iCloudBytes = iCloudAvailable
      ? getFolderSizeBytes(NxPathsService.getICloudRootDirectory())
      : 0;

    let iCloudSyncEnabled = false;
    try {
      const prefs = (await db.get<string, UserPreferences>(
        levelKeys.userPreferences,
        { valueEncoding: "json" }
      )) as UserPreferences;
      iCloudSyncEnabled = Boolean(prefs?.nxICloudSyncEnabled);
    } catch {
      iCloudSyncEnabled = false;
    }

    return {
      buildCacheBytes,
      artworkCacheBytes,
      iCloudBytes,
      iCloudAvailable,
      iCloudSyncEnabled,
      outputFreeBytes: NxPathsService.getDiskFreeBytes(outputDir),
      stagingFreeBytes: NxPathsService.getDiskFreeBytes(stagingDir),
    };
  }

  public static async cleanBuildCache(): Promise<number> {
    const [outputDir, stagingDir, tempDir] = await Promise.all([
      NxPathsService.getOutputDirectory(),
      NxPathsService.getStagingDirectory(),
      NxPathsService.getTempDirectory(),
    ]);
    let freed = 0;
    for (const dir of Array.from(new Set([stagingDir, outputDir, tempDir]))) {
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (isReclaimableBuildItem(entry)) {
          freed += getFolderSizeBytes(full);
          fs.rmSync(full, { recursive: true, force: true });
        } else if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
          for (const subEntry of fs.readdirSync(full)) {
            if (!isReclaimableBuildItem(subEntry)) continue;
            const subFull = path.join(full, subEntry);
            freed += getFolderSizeBytes(subFull);
            fs.rmSync(subFull, { recursive: true, force: true });
          }
        }
      }
    }
    AppLogHub.success(
      "system",
      `Cache de compilação limpo (${(freed / (1024 * 1024)).toFixed(1)} MB liberados).`
    );
    return freed;
  }

  public static async cleanArtworkCache(): Promise<number> {
    const appSupportDir = await NxPathsService.getAppSupportDirectory();
    let freed = 0;
    for (const sub of ["covers", "artwork"]) {
      const dir = path.join(appSupportDir, sub);
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir)) {
        if (entry.endsWith(".custom.jpg")) continue;
        const full = path.join(dir, entry);
        freed += getFolderSizeBytes(full);
        fs.rmSync(full, { recursive: true, force: true });
      }
    }
    AppLogHub.success(
      "system",
      `Cache de arte dos jogos limpo (${(freed / (1024 * 1024)).toFixed(1)} MB liberados).`
    );
    return freed;
  }

  public static async purgeICloudBackups(): Promise<number> {
    const root = NxPathsService.getICloudRootDirectory();
    if (!fs.existsSync(root)) return 0;
    const size = getFolderSizeBytes(root);
    fs.rmSync(root, { recursive: true, force: true });
    AppLogHub.success(
      "system",
      `Backups iCloud removidos (${(size / (1024 * 1024)).toFixed(1)} MB liberados).`
    );
    return size;
  }
}
