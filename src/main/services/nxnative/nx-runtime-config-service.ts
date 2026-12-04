import fs from "node:fs";
import path from "node:path";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxPathsService } from "./nx-paths";
import { NxRuntimeConfigServiceLayer9 } from "./runtime-config/nx-runtime-config-layer-9";
export * from "./runtime-config/nx-runtime-config-shared";

export class NxRuntimeConfigService extends NxRuntimeConfigServiceLayer9 {
  public static async recoverNxNativeSaves(): Promise<{
    recoveredCount: number;
    recoveredGames: string[];
  }> {
    const cloudRoot = NxPathsService.getICloudRootDirectory();
    const canonicalDir = this.getCanonicalMacNxNativeDataDir();
    const recoveredGames: string[] = [];

    if (!fs.existsSync(cloudRoot)) {
      return { recoveredCount: 0, recoveredGames: [] };
    }

    try {
      const entries = fs.readdirSync(cloudRoot);
      for (const entry of entries) {
        if (!/^[0-9A-Fa-f]{16}$/.test(entry)) continue;
        const cloudGameDir = path.join(cloudRoot, entry);
        const localGameDir = path.join(canonicalDir, entry);
        const localSaveDir = path.join(localGameDir, "save");

        fs.mkdirSync(localSaveDir, { recursive: true });

        let recovered = false;
        const cloudDmsync = path.join(cloudGameDir, "save.dmsync");
        const localDmsync = path.join(localGameDir, "save.dmsync");
        const localSaveDmsync = path.join(localSaveDir, "save.dmsync");

        if (fs.existsSync(cloudDmsync)) {
          const cloudMtime = fs.statSync(cloudDmsync).mtimeMs;
          const localMtime = fs.existsSync(localDmsync)
            ? fs.statSync(localDmsync).mtimeMs
            : 0;

          if (!fs.existsSync(localDmsync) || cloudMtime >= localMtime) {
            fs.copyFileSync(cloudDmsync, localDmsync);
            fs.copyFileSync(cloudDmsync, localSaveDmsync);
            recovered = true;
          }
        }

        const cloudSave = path.join(cloudGameDir, "save");
        if (fs.existsSync(cloudSave) && fs.statSync(cloudSave).isDirectory()) {
          const files = fs.readdirSync(cloudSave);
          if (files.length > 0) {
            fs.cpSync(cloudSave, localSaveDir, { recursive: true, force: true });
            recovered = true;
          }
        }

        if (recovered) {
          recoveredGames.push(entry);
        }
      }

      AppLogHub.success(
        "nxnative",
        `Recuperação de saves NxNative concluída: ${recoveredGames.length} jogo(s) restaurados (${recoveredGames.join(", ")}).`
      );
    } catch (err) {
      AppLogHub.warn("nxnative", `Erro ao recuperar saves do nxnative: ${err}`);
    }

    return {
      recoveredCount: recoveredGames.length,
      recoveredGames,
    };
  }
}
