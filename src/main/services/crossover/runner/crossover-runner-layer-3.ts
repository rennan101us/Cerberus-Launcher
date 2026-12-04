import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Game } from "@types";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover-detector";
import { CrossOverProvisioner } from "../crossover-provisioner";
import { logger } from "../../logger";
import { AppLogHub } from "../../app-log-hub";
import { ControllerProfileService } from "../../controllers/controller-profile-service";
import { CrossOverRunnerLayer2 } from "./crossover-runner-layer-2";

export class CrossOverRunnerLayer3 extends CrossOverRunnerLayer2 {
  public static async toWineWindowsPath(
    posixPath: string,
    bottleDir: string
  ): Promise<string> {
    if (/^[a-zA-Z]:[/\\]/.test(posixPath)) {
      return posixPath.replace(/\//g, "\\");
    }

    await this.ensureExternalVolumeDriveMapping(posixPath, bottleDir);

    const absPath = path.resolve(posixPath);
    const driveC = path.join(bottleDir, "drive_c");
    const relDriveC = path.relative(driveC, absPath);

    // 1. Inside bottle's drive_c -> C:\...
    if (!relDriveC.startsWith("..") && !path.isAbsolute(relDriveC)) {
      return relDriveC ? `C:\\${relDriveC.split(path.sep).join("\\")}` : "C:\\";
    }

    // 2. Check dosdevices symlinks (excluding Z:), longest target prefix first
    const dosdevicesDir = path.join(bottleDir, "dosdevices");
    if (fs.existsSync(dosdevicesDir)) {
      try {
        const entries = await fs.promises.readdir(dosdevicesDir);
        const mappedMounts: Array<{ driveLetter: string; target: string }> = [];

        for (const entry of entries) {
          if (entry.length !== 2 || !/^[a-z]:$/i.test(entry)) continue;
          const driveLetter = entry.slice(0, 1).toUpperCase();
          if (driveLetter === "Z") continue;

          const linkPath = path.join(dosdevicesDir, entry);
          try {
            const target = await fs.promises.realpath(linkPath);
            mappedMounts.push({ driveLetter, target });
          } catch {
            // Ignore broken link
          }
        }

        mappedMounts.sort((a, b) => b.target.length - a.target.length);

        for (const { driveLetter, target } of mappedMounts) {
          const relTarget = path.relative(target, absPath);
          if (!relTarget.startsWith("..") && !path.isAbsolute(relTarget)) {
            return relTarget
              ? `${driveLetter}:\\${relTarget.split(path.sep).join("\\")}`
              : `${driveLetter}:\\`;
          }
        }
      } catch {
        // Ignore read error
      }
    }

    // 3. Fallback: Z: drive maps to root / in Wine
    return `Z:\\${absPath.replace(/^\/+/, "").split(path.sep).join("\\")}`;
  }

  public static async launchGame(
    game: Game,
    launchOptionsString?: string | null,
    extra?: {
      args?: string[];
      env?: Record<string, string>;
      onExit?: (code: number | null) => void;
    }
  ): Promise<number | null> {
    if (!game.executablePath) {
      throw new Error(`Game '${game.title}' has no executable path set`);
    }

    const appPath = CrossOverDetector.findCrossOverApp();
    if (!appPath) {
      throw new Error(
        "BloodWine is not installed. Please set it up in Compatibility options."
      );
    }

    // 1. Run automatic BloodWine sync before launching
    await CrossOverProvisioner.resetRW().catch((err) => {
      logger.warn("[BloodWine] Pre-launch BloodWine sync notice", err);
    });

    // 2. Unified single bottle: Cerberus Bottle
    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const bottleName = DEFAULT_BOTTLE_NAME;

    await CrossOverProvisioner.ensureBottle(bottleName).catch((err) => {
      logger.warn(`[BloodWine] Bottle ensure warning for '${bottleName}'`, err);
    });

    const bottleDir = path.join(bottlesDir, bottleName);
    const wineBin = CrossOverDetector.getBinaryPath("wine");
    if (!wineBin) {
      throw new Error("BloodWine binary not found");
    }

    const env = await this.prepareLaunchEnvironment(
      game.macOSCompatibility,
      bottleDir
    );
    env.CX_BOTTLE_PATH = bottlesDir;

    // Apply Launcher Player Name to Wine environment, bottle registry, and game Steam emulator configs
    try {
      const playerName = await this.resolvePlayerName();
      await this.applyPlayerNameToEnvironmentAndGame(
        playerName,
        bottleDir,
        game.executablePath,
        env
      );
    } catch {
      // non-fatal
    }

    // Inject active/per-game controller remapping profile for Windows games via BloodWine
    try {
      const controllerEnv =
        await ControllerProfileService.buildCrossOverControllerEnv({
          controllerProfileId: game.controllerProfileId,
          playerProfileIds: game.playerProfileIds,
        });
      Object.assign(env, controllerEnv);
    } catch {
      // non-fatal
    }

    const workingDir = path.dirname(game.executablePath);
    const windowsWorkingDir = await this.toWineWindowsPath(
      workingDir,
      bottleDir
    );
    const windowsPath = await this.toWineWindowsPath(
      game.executablePath,
      bottleDir
    );

    // Custom/extra env (e.g. Epic launch env) without logging secret tokens
    if (extra?.env) {
      Object.assign(env, extra.env);
    }

    const args: string[] = [
      "--bottle",
      bottleName,
      "--workdir",
      windowsWorkingDir,
      "--wait-children",
      "--cx-app",
      windowsPath,
    ];

    // Append extra store args before logging args
    if (extra?.args?.length) {
      args.push(...extra.args);
    }

    // Append launch options
    const rawOptions = (launchOptionsString || game.launchOptions || "").trim();
    if (rawOptions) {
      args.push(...rawOptions.split(/\s+/));
    }

    logger.info(
      `[BloodWine] Launching game in bottle '${bottleName}': ${game.executablePath} -> ${windowsPath}`
    );

    const proc = spawn(wineBin, args, {
      cwd: workingDir,
      env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    if (extra?.onExit) {
      proc.once("close", (code) => extra.onExit?.(code));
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

    proc.on("error", (error) => {
      logger.error(`[BloodWine] Failed to launch game '${game.title}'`, error);
    });

    proc.unref();

    const pid = proc.pid ?? null;
    return pid;
  }
}
