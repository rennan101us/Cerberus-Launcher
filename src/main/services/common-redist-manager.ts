import { commonRedistPath } from "@main/constants";
import fs from "node:fs";
import cp from "node:child_process";
import path from "node:path";
import { logger } from "./logger";
import { WindowManager } from "./window-manager";
import { db, levelKeys } from "@main/level";
import { CommonRedistManagerLayer1 } from "./common-redist-manager-parts/common-redist-manager-layer-1";
export * from "./common-redist-manager-parts/common-redist-manager-shared";

export class CommonRedistManager extends CommonRedistManagerLayer1 {
  public static async hasPreflightPassed(): Promise<boolean> {
    try {
      const passed = await db.get<string, boolean>(
        levelKeys.commonRedistPassed,
        { valueEncoding: "json" }
      );
      return passed === true;
    } catch {
      return false;
    }
  }

  public static async markPreflightPassed(): Promise<void> {
    await db.put(levelKeys.commonRedistPassed, true, { valueEncoding: "json" });
    logger.log("Common redistributables preflight marked as passed");
  }

  public static async resetPreflightStatus(): Promise<void> {
    try {
      await db.del(levelKeys.commonRedistPassed);
      logger.log("Common redistributables preflight status reset");
    } catch {
      // Key might not exist, ignore
    }
  }

  protected static sendPreflightProgress(
    status: "checking" | "downloading" | "installing" | "complete" | "error",
    detail: string | null
  ) {
    WindowManager.gameLauncherWindow?.webContents.send("preflight-progress", {
      status,
      detail,
    });
  }

  protected static async installCommonRedistForPreflight(): Promise<boolean> {
    return new Promise((resolve) => {
      const abortController = new AbortController();
      const timeout = setTimeout(() => {
        abortController.abort();
        logger.error("Preflight installation timed out");
        resolve(false);
      }, this.installationTimeout);

      const installationCompleteMessage = "Installation complete";

      if (!fs.existsSync(this.installationLog)) {
        fs.writeFileSync(this.installationLog, "");
      }

      fs.watch(this.installationLog, { signal: abortController.signal }, () => {
        fs.readFile(this.installationLog, "utf-8", (err, data) => {
          if (err) {
            logger.error("Error reading preflight log file:", err);
            return;
          }

          const tail = data.split("\n").at(-2)?.trim();

          if (tail) {
            this.sendPreflightProgress("installing", tail);
          }

          if (tail?.includes(installationCompleteMessage)) {
            clearTimeout(timeout);
            if (!abortController.signal.aborted) {
              abortController.abort();
            }
            resolve(true);
          }
        });
      });

      cp.exec(
        path.join(commonRedistPath, "install.bat"),
        {
          windowsHide: true,
        },
        (error) => {
          if (error) {
            logger.error("Failed to run preflight install.bat", error);
            clearTimeout(timeout);
            if (!abortController.signal.aborted) {
              abortController.abort();
            }
            resolve(false);
          }
        }
      );
    });
  }

  public static async runPreflight(): Promise<boolean> {
    logger.log("Running common redistributables preflight check");

    // Short-circuit if preflight already passed
    const alreadyPassed = await this.hasPreflightPassed();
    if (alreadyPassed) {
      logger.log("Preflight already passed, skipping checks");
      this.sendPreflightProgress("complete", null);
      return true;
    }

    // Send initial status to game launcher
    this.sendPreflightProgress("checking", null);

    // First, ensure installer files are downloaded (quick check)
    const canInstall = await this.canInstallCommonRedist();

    if (!canInstall) {
      logger.log("Installer files not downloaded, downloading now");
      this.sendPreflightProgress("downloading", null);

      try {
        await this.downloadCommonRedist();
        logger.log("Installer files downloaded successfully");
      } catch (error) {
        logger.error("Failed to download installer files", error);
        this.sendPreflightProgress("error", "download_failed");
        return false;
      }
    }

    // Always check if redistributables are actually installed on the system
    const systemCheck = this.checkSystemRedistributables();

    if (systemCheck.allInstalled) {
      logger.log("All redistributables are installed on the system");
      await this.markPreflightPassed();
      this.sendPreflightProgress("complete", null);
      return true;
    }

    logger.log(
      "Some redistributables are missing on the system:",
      systemCheck.missing
    );

    // Install redistributables
    logger.log("Installing common redistributables");
    this.sendPreflightProgress("installing", null);

    try {
      const success = await this.installCommonRedistForPreflight();

      if (success) {
        await this.markPreflightPassed();
        this.sendPreflightProgress("complete", null);
        logger.log("Preflight completed successfully");
        return true;
      }

      logger.error("Preflight installation did not complete successfully");
      this.sendPreflightProgress("error", "install_failed");
      return false;
    } catch (error) {
      logger.error("Preflight installation error", error);
      this.sendPreflightProgress("error", "install_failed");
      return false;
    }
  }
}
