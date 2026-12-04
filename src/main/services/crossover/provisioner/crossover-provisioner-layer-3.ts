import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import type { RedWineBottleConfig } from "@types";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover-detector";
import { ApfsPrefixManager } from "../apfs-prefix-manager";
import { logger } from "../../logger";
import { CrossOverProvisionerLayer2 } from "./crossover-provisioner-layer-2";

export class CrossOverProvisionerLayer3 extends CrossOverProvisionerLayer2 {
  public static async getBottleConfig(
    _bottleName = DEFAULT_BOTTLE_NAME
  ): Promise<RedWineBottleConfig> {
    const defaults: RedWineBottleConfig = {
      graphicsBackend: "d3dmetal",
      syncMode: "msync",
      windowsVersion: "win11",
      rosettaAvx: true,
      metalHud: false,
      highResolutionMode: false,
      audioDriver: "coreaudio",
      sdlGamepadEnabled: true,
      tlsModernEnabled: true,
    };

    try {
      const bottlesDir = await CrossOverDetector.getBottlesDirectory();
      const bottleDir = path.join(bottlesDir, DEFAULT_BOTTLE_NAME);
      const confPath = path.join(bottleDir, "cxbottle.conf");
      if (!fs.existsSync(confPath)) return defaults;

      const content = await fs.promises.readFile(confPath, "utf-8");
      const readConfKey = (key: string): string | null => {
        const match = content.match(
          new RegExp(`^"${key}"\\s*=\\s*"([^"]*)"`, "m")
        );
        return match?.[1] ?? null;
      };

      const rawBackend = readConfKey("CX_GRAPHICS_BACKEND");
      if (
        rawBackend === "d3dmetal" ||
        rawBackend === "dxmt" ||
        rawBackend === "dxvk" ||
        rawBackend === "wined3d"
      ) {
        defaults.graphicsBackend = rawBackend;
      }

      const rawMsync = readConfKey("WINEMSYNC");
      const rawEsync = readConfKey("WINEESYNC");
      if (rawMsync === "1") defaults.syncMode = "msync";
      else if (rawEsync === "1") defaults.syncMode = "esync";
      else if (rawMsync === "0" && rawEsync === "0") defaults.syncMode = "none";

      const rawWin = readConfKey("WindowsVersion");
      if (rawWin === "win10" || rawWin === "win11" || rawWin === "win7") {
        defaults.windowsVersion = rawWin;
      }

      const rawAvx = readConfKey("ROSETTA_ADVERTISE_AVX");
      if (rawAvx !== null) defaults.rosettaAvx = rawAvx === "1";

      const rawHud = readConfKey("MTL_HUD_ENABLED");
      if (rawHud !== null) defaults.metalHud = rawHud === "1";

      const rawRetina = readConfKey("RETINA_MODE");
      if (rawRetina !== null) defaults.highResolutionMode = rawRetina === "1";

      const userRegPath = path.join(bottleDir, "user.reg");
      if (fs.existsSync(userRegPath)) {
        const reg = await fs.promises.readFile(userRegPath, "utf-8");
        defaults.sdlGamepadEnabled =
          reg.includes('"Enable SDL"=dword:00000001') ||
          !reg.includes('"Enable SDL"=dword:00000000');
        defaults.tlsModernEnabled = reg.includes(
          '"SecureProtocols"=dword:00000a80'
        );
      }
    } catch {
      // return defaults
    }

    return defaults;
  }

  public static async ensureBottle(
    bottleName = DEFAULT_BOTTLE_NAME,
    bottlesDir?: string
  ): Promise<string> {
    if (bottleName === DEFAULT_BOTTLE_NAME) {
      await this.migrateLegacyBottlesToHeadBottle();
    }

    bottlesDir ??= await CrossOverDetector.getBottlesDirectory();
    if (!fs.existsSync(bottlesDir)) {
      await fs.promises.mkdir(bottlesDir, { recursive: true });
    }

    const bottleDir = path.join(bottlesDir, bottleName);
    const confPath = path.join(bottleDir, "cxbottle.conf");

    if (fs.existsSync(confPath)) {
      await this.configureBottleOptimalDefaults(bottleDir);
      return bottleDir;
    }

    const runtimeTemplateId = "win10_64_default";
    const cloned = await ApfsPrefixManager.cloneFromTemplate(
      bottlesDir,
      runtimeTemplateId,
      bottleDir
    ).catch(() => ({ usedCoW: false, fromTemplate: false }));

    if (cloned.fromTemplate && fs.existsSync(confPath)) {
      logger.info(
        `[BloodWine] Cloned bottle '${bottleName}' from APFS template (CoW=${cloned.usedCoW}) in ~1s.`
      );
      await this.configureBottleOptimalDefaults(bottleDir);
      return bottleDir;
    }

    const cxbottleBin = CrossOverDetector.getBinaryPath("cxbottle");
    if (!cxbottleBin) {
      throw new Error("BloodWine command-line tool 'cxbottle' not found");
    }

    logger.info(
      `[BloodWine] Creating bottle '${bottleName}' with win10_64 template...`
    );

    await new Promise<void>((resolve, reject) => {
      const proc = spawn(
        cxbottleBin,
        ["--bottle", bottleName, "--create", "--template", "win10_64"],
        {
          env: {
            ...process.env,
            CX_BOTTLE_PATH: bottlesDir,
          },
          stdio: "ignore",
        }
      );

      proc.on("close", (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`cxbottle exited with code ${code}`));
        }
      });

      proc.on("error", reject);
    });

    // Save clean bottle as APFS template in background for instant (~1s) future clones
    void ApfsPrefixManager.ensurePrefixTemplate(
      bottlesDir,
      runtimeTemplateId,
      async (stagingDir) => {
        await ApfsPrefixManager.cloneDirectoryCoW(bottleDir, stagingDir);
      }
    ).catch((err) => {
      logger.warn("[BloodWine] Failed to cache APFS prefix template:", err);
    });

    await this.configureBottleOptimalDefaults(bottleDir);
    return bottleDir;
  }
}
