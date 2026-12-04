import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { GptkInstallResult } from "@types";
import { logger } from "../../logger";
import { BloodWineRuntimeServiceLayer1 } from "./bloodwine-layer-1";
import {
  execFileAsync,
  findDirRecursive,
  readPlistVersion,
} from "./bloodwine-shared";

export class BloodWineRuntimeServiceLayer2 extends BloodWineRuntimeServiceLayer1 {
  public static async installGptkFromDmg(
    dmgPath: string,
    options?: { targetCrossOverAppPath?: string | null }
  ): Promise<GptkInstallResult> {
    const resolvedDmg = path.resolve(dmgPath);
    if (!fs.existsSync(resolvedDmg)) {
      return {
        success: false,
        d3dmetalVersion: null,
        unmounted: false,
        error: `Arquivo DMG não encontrado: ${resolvedDmg}`,
      };
    }

    const mountPoint = fs.mkdtempSync(
      path.join(os.tmpdir(), "cerberus-gptk-dmg-")
    );
    let mounted = false;
    let unmounted = false;

    try {
      await execFileAsync(
        "/usr/bin/hdiutil",
        [
          "attach",
          "-nobrowse",
          "-readonly",
          "-mountpoint",
          mountPoint,
          resolvedDmg,
        ],
        { timeout: 60_000 }
      );
      mounted = true;

      const frameworkSrc = findDirRecursive(mountPoint, "D3DMetal.framework");
      if (!frameworkSrc) {
        return {
          success: false,
          d3dmetalVersion: null,
          unmounted: false,
          error:
            "D3DMetal.framework não encontrado dentro do DMG. Verifique se é o DMG oficial do Apple Game Porting Toolkit.",
        };
      }

      const wineLibsSrc =
        findDirRecursive(mountPoint, "x86_64-windows") ??
        findDirRecursive(mountPoint, "wine");

      const targets: string[] = [this.getGptkLibDir()];
      if (
        options?.targetCrossOverAppPath &&
        fs.existsSync(options.targetCrossOverAppPath)
      ) {
        targets.push(
          path.join(
            options.targetCrossOverAppPath,
            "Contents",
            "SharedSupport",
            "CrossOver",
            "lib64",
            "apple_gptk"
          )
        );
      }

      for (const targetGptkDir of targets) {
        const externalDest = path.join(targetGptkDir, "external");
        await fs.promises.mkdir(externalDest, { recursive: true });
        await execFileAsync("/usr/bin/ditto", [
          frameworkSrc,
          path.join(externalDest, "D3DMetal.framework"),
        ]);

        const libd3dShared = path.join(
          path.dirname(frameworkSrc),
          "libd3dshared.dylib"
        );
        if (fs.existsSync(libd3dShared)) {
          await fs.promises.copyFile(
            libd3dShared,
            path.join(externalDest, "libd3dshared.dylib")
          );
        }

        if (wineLibsSrc) {
          const wineDest = path.join(targetGptkDir, "wine", "x86_64-windows");
          await fs.promises.mkdir(wineDest, { recursive: true });
          await execFileAsync("/usr/bin/ditto", [wineLibsSrc, wineDest]);
        }
      }

      const d3dmetalVersion = await readPlistVersion(
        path.join(
          this.getGptkLibDir(),
          "external",
          "D3DMetal.framework",
          "Versions",
          "A",
          "Resources",
          "Info.plist"
        )
      );

      logger.info(
        `[BloodWine] Installed D3DMetal ${d3dmetalVersion ?? "unknown"} from ${resolvedDmg}`
      );

      return {
        success: true,
        d3dmetalVersion,
        unmounted: true,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Falha ao instalar GPTK DMG";
      logger.error("[BloodWine] GPTK DMG install failed", error);
      return {
        success: false,
        d3dmetalVersion: null,
        unmounted: false,
        error: message,
      };
    } finally {
      if (mounted) {
        try {
          await execFileAsync("/usr/bin/hdiutil", [
            "detach",
            mountPoint,
            "-force",
          ]);
          unmounted = true;
        } catch (detachErr) {
          logger.warn(
            `[BloodWine] Failed to detach DMG mount ${mountPoint}`,
            detachErr
          );
        }
      }
      await fs.promises
        .rm(mountPoint, { recursive: true, force: true })
        .catch(() => {});
      logger.info(
        `[BloodWine] DMG cleanup completed (unmounted=${String(unmounted)})`
      );
    }
  }
}
