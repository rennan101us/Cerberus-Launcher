import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover-detector";
import { CrossOverProvisioner } from "../crossover-provisioner";
import { logger } from "../../logger";
import { AppLogHub } from "../../app-log-hub";
import { waitForInstallerSpawn } from "../bottle-installer-process";
import {
  autoFixFitGirlRepack,
  applyInstallerSafeBottleConfig,
  buildInstallerEnvOverrides,
  buildInstallerWineArgs,
  cleanupStaleInnoTempDirs,
  detectRepackInstaller,
  prepareShortInstallerLink,
  prepareShortRepackTempLink,
  removeShortInstallerLink,
  removeShortRepackTempLink,
  restoreBottleOptimalConfig,
  startRepackTempInterceptor,
} from "../wine-installer-helpers";
import { updateInstallerSafeLockPid } from "../installer-safe-bottle";
import { CrossOverRunnerLayer3 } from "./crossover-runner-layer-3";
import { flushIdleBottleWineserver } from "./crossover-runner-shared";
import type { CrossOverInstallerOptions } from "./crossover-runner-shared";

export class CrossOverRunnerLayer4 extends CrossOverRunnerLayer3 {
  public static async launchControlPanelTool(
    tool: "winecfg" | "joy" | "reboot" | "taskmgr" | "inetcpl"
  ): Promise<{ success: boolean; error?: string }> {
    const commands: Record<string, string[]> = {
      winecfg: ["winecfg"],
      joy: ["control", "joy.cpl"],
      reboot: ["wineboot", "-r"],
      taskmgr: ["taskmgr"],
      inetcpl: ["control", "inetcpl.cpl"],
    };
    const command = commands[tool];
    if (!command) return { success: false, error: "Unknown tool" };

    try {
      const wineBin = CrossOverDetector.getBinaryPath("wine");
      if (!wineBin) throw new Error("BloodWine is not installed");

      const bottlesDir = await CrossOverDetector.getBottlesDirectory();
      const bottleName = DEFAULT_BOTTLE_NAME;
      await CrossOverProvisioner.ensureBottle(bottleName);
      const bottleDir = path.join(bottlesDir, bottleName);

      const env = await this.prepareLaunchEnvironment(undefined, bottleDir);
      env.CX_BOTTLE_PATH = bottlesDir;

      const proc = spawn(
        wineBin,
        ["--bottle", bottleName, "--cx-app", ...command],
        { env, stdio: "ignore", detached: true }
      );
      proc.on("error", (err) =>
        logger.warn(`[BloodWine] Control panel tool '${tool}' failed`, err)
      );
      proc.unref();
      AppLogHub.step("crossover", `Painel de Controle: ${command.join(" ")}`);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  protected static async executeReservedInstaller(
    options: CrossOverInstallerOptions,
    bottleName: string,
    bottleDir: string,
    bottlesDir: string,
    releaseBottle: () => void
  ): Promise<{ spawned: true; pid?: number }> {
    const wineBin = CrossOverDetector.getBinaryPath("wine");
    if (!wineBin) {
      throw new Error("BloodWine binary not found");
    }

    const repackInfo = detectRepackInstaller(options.installerPath);
    const isRepack = repackInfo.isRepack;
    const workingDir = path.dirname(options.installerPath);
    const installerFileName = path.basename(options.installerPath);

    let originalBottleConf: string | null = null;
    let tempInterceptor: ReturnType<typeof startRepackTempInterceptor> | null =
      null;

    let shortLinkPath: string | null = null;
    let shortTempLinkPath: string | null = null;
    let hostTempDir: string | null = null;
    const cleanup = async () => {
      tempInterceptor?.stop();
      removeShortInstallerLink(shortLinkPath);
      removeShortRepackTempLink(shortTempLinkPath, hostTempDir);
      if (isRepack) {
        try {
          cleanupStaleInnoTempDirs(bottleDir);
        } finally {
          await restoreBottleOptimalConfig(bottleDir, originalBottleConf);
          await flushIdleBottleWineserver(bottleDir, bottlesDir);
        }
      }
    };

    try {
      if (isRepack) {
        const cleaned = cleanupStaleInnoTempDirs(bottleDir);
        if (cleaned > 0) {
          logger.info(
            `[BloodWine] Removed ${cleaned} stale Inno Setup temp folder(s) before repack install`
          );
        }
        autoFixFitGirlRepack(workingDir);
        originalBottleConf = await applyInstallerSafeBottleConfig(bottleDir);
        await flushIdleBottleWineserver(bottleDir, bottlesDir);
        tempInterceptor = startRepackTempInterceptor(bottleDir, workingDir);
      }

      const defaultGamesDir = path.join(bottleDir, "drive_c", "Games");
      try {
        fs.mkdirSync(defaultGamesDir, { recursive: true });
      } catch {
        // ignore
      }

      const envOverrides = buildInstallerEnvOverrides(isRepack);
      if (isRepack) {
        const tempLink = prepareShortRepackTempLink(bottleDir, workingDir);
        if (tempLink.linkPath) {
          shortTempLinkPath = tempLink.linkPath;
          hostTempDir = tempLink.hostTempDir;
          envOverrides.TEMP = tempLink.windowsTempDir;
          envOverrides.TMP = tempLink.windowsTempDir;
        }
      }
      const env = await this.prepareLaunchEnvironment(
        options.compatibility,
        bottleDir
      );
      env.CX_BOTTLE_PATH = bottlesDir;
      Object.assign(env, envOverrides);
      if (isRepack) {
        env.ROSETTA_ADVERTISE_AVX = "0";
        env.ROSETTA_ENABLE_AVX = "0";
      }

      let windowsWorkingDir = await this.toWineWindowsPath(
        workingDir,
        bottleDir
      );
      let windowsPath = await this.toWineWindowsPath(
        options.installerPath,
        bottleDir
      );

      if (isRepack) {
        const shortLink = prepareShortInstallerLink(
          bottleDir,
          workingDir,
          installerFileName
        );
        if (shortLink.linkPath) {
          shortLinkPath = shortLink.linkPath;
          windowsWorkingDir = shortLink.windowsWorkingDir;
          windowsPath = shortLink.windowsPath;
          autoFixFitGirlRepack(shortLink.linkPath);
        }
      }

      const ext = path.extname(options.installerPath).toLowerCase();
      let installerArgs = options.extraArgs ?? [];
      if (isRepack && ext === ".exe") {
        const hasDir = installerArgs.some((arg) =>
          arg.toUpperCase().startsWith("/DIR=")
        );
        if (!hasDir) {
          const rawName = path.basename(workingDir);
          const cleanName = rawName.replace(/[^\w\s.-]/g, "").trim();
          const targetPath = cleanName
            ? `C:\\Games\\${cleanName}`
            : `C:\\Games`;
          installerArgs = [...installerArgs, `/DIR=${targetPath}`];
        }
      }

      const args = buildInstallerWineArgs({
        bottleName,
        windowsWorkingDir,
        windowsPath,
        ext,
        isRepack,
        extraArgs: installerArgs,
        envOverrides,
      });

      if (isRepack) {
        const tag = repackInfo.isFitGirl
          ? "FitGirl Safe Mode"
          : "Repack Safe Mode";
        logger.info(
          `[BloodWine] ${tag} active (${repackInfo.reason}): MSync/D3DMetal disabled, interceptor active (1 thread / 512MB RAM), short path ${windowsPath}`
        );
        AppLogHub.step(
          "crossover",
          `${tag} ativado: Interceptador de Temp ativo (1 thread / 512MB RAM), MSync/D3DMetal desativados e destino padrão C:\\Games na ${bottleName}.`
        );
      }

      logger.info(
        `[BloodWine] Executing installer in bottle '${bottleName}': ${options.installerPath} -> ${windowsPath} (workdir: ${windowsWorkingDir})`
      );
      AppLogHub.step(
        "crossover",
        `Iniciando instalador na ${bottleName}: ${installerFileName}`
      );

      const proc: ChildProcess = spawn(wineBin, args, {
        cwd: workingDir,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });

      if (isRepack && proc.pid) {
        await updateInstallerSafeLockPid(bottleDir, proc.pid);
      }

      proc.stdout?.on("data", (chunk: Buffer) => {
        const text = chunk.toString().trim();
        if (text) {
          logger.info(`[RedWine:${bottleName}] ${text}`);
          AppLogHub.info("crossover", `[${bottleName}] ${text}`);
        }
      });
      proc.stderr?.on("data", (chunk: Buffer) => {
        const text = chunk.toString().trim();
        if (text) {
          logger.warn(`[RedWine:${bottleName}] ${text}`);
          AppLogHub.warn("crossover", `[${bottleName}] ${text}`);
        }
      });

      await waitForInstallerSpawn(
        proc,
        (code) => {
          void cleanup()
            .catch((error) => {
              logger.warn("[BloodWine] Failed to clean up installer", error);
            })
            .finally(() => {
              releaseBottle();
              options.onExit?.(code);
            })
            .catch((error) => {
              logger.warn("[BloodWine] Installer exit handler failed", error);
            });
        },
        (error) => logger.warn("[BloodWine] Installer process error", error)
      );
      return { spawned: true, pid: proc.pid };
    } catch (error) {
      await cleanup().catch((cleanupError) => {
        logger.warn("[BloodWine] Failed to clean up installer", cleanupError);
      });
      throw error;
    }
  }
}
