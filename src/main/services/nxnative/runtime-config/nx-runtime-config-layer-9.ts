import fs from "node:fs";
import path from "node:path";
import type { NxGameModItem, UserPreferences } from "@types";
import { db, levelKeys } from "@main/level";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxPathsService } from "../nx-paths";
import { setMacFolderCoverIcon, resetMacFolderIcon } from "@main/services/mac-folder-icon-service";
import { NxRuntimeConfigServiceLayer8 } from "./nx-runtime-config-layer-8";

export class NxRuntimeConfigServiceLayer9 extends NxRuntimeConfigServiceLayer8 {
  public static async deleteMod(
    titleId: string,
    folderPath: string
  ): Promise<NxGameModItem[]> {
    if (fs.existsSync(folderPath)) {
      fs.rmSync(folderPath, { recursive: true, force: true });
    }
    return this.discoverMods(titleId);
  }

  public static async getSaveDirectory(titleId: string): Promise<string> {
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const dir = path.join(appSupport, titleId.toUpperCase(), "save");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  protected static rewriteEnvSaveEntries(
    envFile: string,
    localSave: string,
    cloudRoot: string | null
  ): void {
    fs.mkdirSync(path.dirname(envFile), { recursive: true });
    const existing = fs.existsSync(envFile)
      ? fs.readFileSync(envFile, "utf8")
      : "";
    const filtered = existing
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((trimmed) => {
        if (!trimmed) return false;
        const eqIdx = trimmed.indexOf("=");
        const key = (eqIdx >= 0 ? trimmed.slice(0, eqIdx) : trimmed).trim();
        const val = eqIdx >= 0 ? trimmed.slice(eqIdx + 1).trim() : "";
        if (
          (key === "DM_SAVE" ||
            key === "DM_PSO_ARCHIVE" ||
            key === "DM_PSO_USER") &&
          this.isCloudDocsPath(val)
        ) {
          return false;
        }
        if (key === "DM_SAVE" || key === "DM_SAVE_SYNC") return false;
        return true;
      });
    // DM_SAVE must always stay local APFS so dmhost Metal PSO archives never land on CloudDocs.
    filtered.push(`DM_SAVE=${localSave}`);
    if (cloudRoot) {
      filtered.push(`DM_SAVE_SYNC=${cloudRoot}`);
    }
    fs.writeFileSync(envFile, `${filtered.join("\n")}\n`, "utf8");
  }

  public static async setGameICloudSync(
    titleId: string,
    enabled: boolean,
    coverImagePath?: string | null
  ): Promise<{ ok: boolean; enabled: boolean; error?: string }> {
    const up = titleId.toUpperCase();
    const canonicalDir = this.getCanonicalMacNxNativeDataDir();
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const localSave = path.join(canonicalDir, up, "save");
    const cloudRoot = NxPathsService.getICloudRootDirectory();
    const cloudGameDir = path.join(cloudRoot, up);
    const cloudSave = path.join(cloudGameDir, "save");

    const envFiles = Array.from(
      new Set([
        path.join(canonicalDir, up, "env.txt"),
        path.join(appSupport, up, "env.txt"),
        path.join(
          NxPathsService.getDefaultAppSupportDirectory(),
          up,
          "env.txt"
        ),
      ])
    );

    if (enabled) {
      if (!NxPathsService.isICloudDriveAvailable()) {
        return {
          ok: false,
          enabled: false,
          error: "iCloud Drive não está disponível neste Mac.",
        };
      }
      try {
        fs.mkdirSync(localSave, { recursive: true });
        fs.mkdirSync(cloudSave, { recursive: true });

        // Sync local APFS save files to iCloud
        if (
          fs.existsSync(localSave) &&
          !fs.lstatSync(localSave).isSymbolicLink()
        ) {
          if (fs.readdirSync(localSave).length > 0) {
            fs.cpSync(localSave, cloudSave, { recursive: true, force: true });
          } else if (fs.existsSync(cloudSave)) {
            fs.cpSync(cloudSave, localSave, { recursive: true, force: false });
          }
        }

        // Also sync save.dmsync binary
        const localDmsync = path.join(canonicalDir, up, "save.dmsync");
        const cloudDmsync = path.join(cloudGameDir, "save.dmsync");
        if (fs.existsSync(localDmsync) && !fs.existsSync(cloudDmsync)) {
          fs.copyFileSync(localDmsync, cloudDmsync);
        } else if (fs.existsSync(cloudDmsync) && !fs.existsSync(localDmsync)) {
          fs.copyFileSync(cloudDmsync, localDmsync);
        }

        // Apply game cover art as custom folder icon on the iCloud folder
        if (coverImagePath && fs.existsSync(coverImagePath)) {
          await setMacFolderCoverIcon(cloudGameDir, coverImagePath);
        }

        for (const envFile of envFiles) {
          this.rewriteEnvSaveEntries(envFile, localSave, cloudRoot);
        }

        // Ensure global preference reflects enabled
        try {
          const prefs = (await db.get<string, UserPreferences>(
            levelKeys.userPreferences,
            { valueEncoding: "json" }
          )) as UserPreferences;
          if (!prefs?.nxICloudSyncEnabled) {
            await db.put(
              levelKeys.userPreferences,
              { ...(prefs || {}), nxICloudSyncEnabled: true },
              { valueEncoding: "json" }
            );
          }
        } catch {
          // ignore
        }

        AppLogHub.success(
          "nxnative",
          `Sincronização iCloud ativada para ${up} (save local em APFS + sync CloudDocs com capa personalizada).`
        );
        return { ok: true, enabled: true };
      } catch (err) {
        return {
          ok: false,
          enabled: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    } else {
      try {
        fs.mkdirSync(localSave, { recursive: true });
        if (fs.existsSync(cloudSave)) {
          fs.cpSync(cloudSave, localSave, { recursive: true, force: true });
        }
        const cloudDmsync = path.join(cloudGameDir, "save.dmsync");
        const localDmsync = path.join(canonicalDir, up, "save.dmsync");
        if (fs.existsSync(cloudDmsync)) {
          fs.copyFileSync(cloudDmsync, localDmsync);
        }

        // Reset custom icon on the iCloud folder
        await resetMacFolderIcon(cloudGameDir);

        for (const envFile of envFiles) {
          if (fs.existsSync(envFile)) {
            this.rewriteEnvSaveEntries(envFile, localSave, null);
          }
        }
        AppLogHub.info(
          "nxnative",
          `Sincronização iCloud desativada para ${up} (saves revertidos para pasta local de saves).`
        );
        return { ok: true, enabled: false };
      } catch (err) {
        return {
          ok: false,
          enabled: true,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  }
}
