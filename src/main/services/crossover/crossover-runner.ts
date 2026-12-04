import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "./crossover-detector";
import { CrossOverProvisioner } from "./crossover-provisioner";
import { logger } from "../logger";
import { AppLogHub } from "../app-log-hub";
import {
  hasMultipleInstallerBottlesReserved,
  reserveInstallerBottle,
} from "./bottle-installer-process";
import { CrossOverRunnerLayer4 } from "./runner/crossover-runner-layer-4";
import type { CrossOverInstallerOptions } from "./runner/crossover-runner-shared";

export { detectRepackInstaller } from "./runner/crossover-runner-shared";

export class CrossOverRunner extends CrossOverRunnerLayer4 {
  public static async executeInstaller(
    options: CrossOverInstallerOptions
  ): Promise<{ spawned: true; pid?: number }> {
    const appPath = CrossOverDetector.findCrossOverApp();
    if (!appPath) {
      throw new Error("BloodWine is not installed");
    }

    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const bottleName = options.bottleName ?? DEFAULT_BOTTLE_NAME;
    if (
      !bottleName ||
      ["..", "."].includes(bottleName) ||
      path.basename(bottleName) !== bottleName
    ) {
      throw new Error("Invalid BloodWine bottle name");
    }
    const bottleDir = path.join(bottlesDir, bottleName);
    const releaseBottle = reserveInstallerBottle(bottleDir);
    try {
      // The refresh scans every bottle. Finish it before starting any installer.
      if (!this.installerRefresh && !hasMultipleInstallerBottlesReserved()) {
        this.installerRefresh = CrossOverProvisioner.resetRW()
          .catch((error) => {
            logger.warn(
              "[BloodWine] Pre-installer BloodWine sync notice",
              error
            );
          })
          .finally(() => {
            this.installerRefresh = null;
          });
      }
      await this.installerRefresh;

      if (!fs.existsSync(path.join(bottleDir, "cxbottle.conf"))) {
        await CrossOverProvisioner.ensureBottle(bottleName, bottlesDir);
      }
      return await this.executeReservedInstaller(
        options,
        bottleName,
        bottleDir,
        bottlesDir,
        releaseBottle
      );
    } catch (error) {
      releaseBottle();
      throw error;
    }
  }

  public static async runCommandAndWait(
    executablePath: string,
    extraArgs: string[] = [],
    options?: {
      bottleName?: string;
      timeoutMs?: number;
    }
  ): Promise<{ ok: boolean; exitCode: number | null; error?: string }> {
    const appPath = CrossOverDetector.findCrossOverApp();
    if (!appPath) {
      return {
        ok: false,
        exitCode: null,
        error: "BloodWine is not installed",
      };
    }

    const wineBin = CrossOverDetector.getBinaryPath("wine");
    if (!wineBin) {
      return {
        ok: false,
        exitCode: null,
        error: "BloodWine binary not found",
      };
    }

    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const bottleName = options?.bottleName || DEFAULT_BOTTLE_NAME;
    await CrossOverProvisioner.ensureBottle(bottleName).catch((err) => {
      logger.warn(`[BloodWine] Bottle ensure warning for '${bottleName}'`, err);
    });
    const bottleDir = path.join(bottlesDir, bottleName);

    const env = await this.prepareLaunchEnvironment(undefined, bottleDir);
    env.CX_BOTTLE_PATH = bottlesDir;

    const workingDir = path.dirname(executablePath);
    const windowsWorkingDir = await this.toWineWindowsPath(
      workingDir,
      bottleDir
    );
    const windowsPath = await this.toWineWindowsPath(executablePath, bottleDir);

    const args = [
      "--bottle",
      bottleName,
      "--workdir",
      windowsWorkingDir,
      "--wait-children",
      "--cx-app",
      windowsPath,
      ...extraArgs,
    ];

    const timeoutMs = options?.timeoutMs ?? 600_000;
    logger.info(
      `[BloodWine] Running command and waiting in '${bottleName}': ${executablePath}`
    );
    AppLogHub.step(
      "crossover",
      `Executando ${path.basename(executablePath)} em ${bottleName}...`
    );

    return await new Promise((resolve) => {
      let settled = false;
      const finish = (res: {
        ok: boolean;
        exitCode: number | null;
        error?: string;
      }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      };

      const proc: ChildProcess = spawn(wineBin, args, {
        cwd: workingDir,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });

      const timer = setTimeout(() => {
        try {
          proc.kill("SIGTERM");
        } catch {
          // ignore
        }
        finish({
          ok: false,
          exitCode: null,
          error: `Timeout running ${path.basename(executablePath)}`,
        });
      }, timeoutMs);

      proc.stdout?.on("data", (chunk: Buffer) => {
        const text = chunk.toString().trim();
        if (text) AppLogHub.info("crossover", `[${bottleName}] ${text}`);
      });
      proc.stderr?.on("data", (chunk: Buffer) => {
        const text = chunk.toString().trim();
        if (text) AppLogHub.warn("crossover", `[${bottleName}] ${text}`);
      });

      proc.once("close", (code) => {
        finish({
          ok: code === 0 || code === null,
          exitCode: code,
          ...(code !== null && code !== 0
            ? { error: `Exited with code ${code}` }
            : {}),
        });
      });
      proc.once("error", (err) => {
        finish({
          ok: false,
          exitCode: null,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    });
  }
}
