import fs from "node:fs";
import path from "node:path";
import { gamesSublevel } from "@main/level";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover-detector";
import { logger } from "../../logger";
import { CrossOverProvisionerLayer1 } from "./crossover-provisioner-layer-1";
import { hasRealGamesInsideBottle } from "./crossover-provisioner-shared";

export class CrossOverProvisionerLayer2 extends CrossOverProvisionerLayer1 {
  public static async migrateLegacyBottlesToHeadBottle(): Promise<void> {
    if (process.platform !== "darwin") return;
    if (this.migrationPromise) {
      return this.migrationPromise;
    }

    this.migrationPromise = (async () => {
      try {
        const bottlesDir = await CrossOverDetector.getBottlesDirectory();
        if (!fs.existsSync(bottlesDir)) {
          await fs.promises.mkdir(bottlesDir, { recursive: true });
        }

        const steamDir = path.join(bottlesDir, "Steam");
        const legacyHeadDir = path.join(bottlesDir, "Head Bottle");
        const headDir = path.join(bottlesDir, DEFAULT_BOTTLE_NAME);
        const hydraDir = path.join(bottlesDir, "HydraGames");

        if (fs.existsSync(legacyHeadDir) && !fs.existsSync(headDir)) {
          await fs.promises.rename(legacyHeadDir, headDir);
          logger.info(
            `[BloodWine] Migrated 'Head Bottle' -> '${DEFAULT_BOTTLE_NAME}'`
          );
        }

        if (fs.existsSync(steamDir) && !fs.existsSync(headDir)) {
          await fs.promises.rename(steamDir, headDir);
          logger.info(
            `[BloodWine] Migrated Steam bottle -> '${DEFAULT_BOTTLE_NAME}'`
          );
        }

        if (fs.existsSync(hydraDir) && hydraDir !== headDir) {
          const hasGames = await hasRealGamesInsideBottle(hydraDir);
          if (!hasGames) {
            await fs.promises.rm(hydraDir, { recursive: true, force: true });
            logger.info("[BloodWine] Removed empty legacy 'HydraGames' bottle");
          }
        }

        // Update saved library entries referencing legacy /Bottles/Steam or /Bottles/HydraGames
        const entries = await gamesSublevel
          .iterator()
          .all()
          .catch(() => []);
        for (const [key, game] of entries) {
          if (!game || game.isDeleted) continue;

          let updated = false;
          const next = { ...game };

          const rewriteLegacyPath = (
            val?: string | null
          ): string | null | undefined => {
            if (!val) return val;
            let result = val;
            if (result.includes("/Bottles/Head Bottle")) {
              result = result.replace(
                /\/Bottles\/Head Bottle(?=\/|$)/g,
                `/Bottles/${DEFAULT_BOTTLE_NAME}`
              );
            }
            if (result.includes("/Bottles/Steam")) {
              result = result.replace(
                /\/Bottles\/Steam(?=\/|$)/g,
                `/Bottles/${DEFAULT_BOTTLE_NAME}`
              );
            }
            if (result.includes("/Bottles/HydraGames")) {
              result = result.replace(
                /\/Bottles\/HydraGames(?=\/|$)/g,
                `/Bottles/${DEFAULT_BOTTLE_NAME}`
              );
            }
            return result;
          };

          const newExec = rewriteLegacyPath(next.executablePath);
          if (newExec !== next.executablePath) {
            next.executablePath = newExec;
            updated = true;
          }

          const newPrefix = rewriteLegacyPath(next.winePrefixPath);
          if (newPrefix !== next.winePrefixPath) {
            next.winePrefixPath = newPrefix;
            updated = true;
          }

          if (
            next.macOSCompatibility?.bottleName === "Head Bottle" ||
            next.macOSCompatibility?.bottleName === "Steam" ||
            next.macOSCompatibility?.bottleName === "HydraGames"
          ) {
            next.macOSCompatibility = {
              ...next.macOSCompatibility,
              bottleName: DEFAULT_BOTTLE_NAME,
            };
            updated = true;
          }

          if (updated) {
            await gamesSublevel.put(key, next);
          }
        }

        if (fs.existsSync(path.join(headDir, "cxbottle.conf"))) {
          await this.configureBottleOptimalDefaults(headDir);
        }
      } catch (error) {
        logger.warn("[BloodWine] Legacy bottle migration notice", error);
      }
    })();

    try {
      await this.migrationPromise;
    } finally {
      this.migrationPromise = null;
    }
  }

  public static async resetRW(): Promise<{
    success: boolean;
    message: string;
  }> {
    try {
      const { ExtensionRegistry } = await import(
        "../../extensions/extension-registry"
      );
      if (ExtensionRegistry.hasExtension("reset-rw")) {
        const bottlesDir = await CrossOverDetector.getBottlesDirectory();
        return await ExtensionRegistry.runAction("reset-rw", { bottlesDir });
      }
      return {
        success: true,
        message: "Nenhuma extensão de manutenção instalada.",
      };
    } catch (error) {
      logger.error(
        "[BloodWine] Environment maintenance hook failed",
        error instanceof Error ? error.stack || error.message : String(error)
      );
      return {
        success: false,
        message: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  public static async resetTrial(): Promise<{
    success: boolean;
    message: string;
  }> {
    return this.resetRW();
  }

  public static async applyRecommendedWineLibraries(
    bottleName = DEFAULT_BOTTLE_NAME
  ): Promise<{ success: boolean; bottleDir: string }> {
    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const bottleDir = path.join(bottlesDir, bottleName);
    await this.ensureUserRegSettings(bottleDir);
    return {
      success: fs.existsSync(path.join(bottleDir, "user.reg")),
      bottleDir,
    };
  }
}
