import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import type {
  CrossOverProvisionProgress,
  HeadBottleDependenciesStatus,
} from "@types";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover-detector";
import { downloadToFile, removeFileQuietly } from "../../download-to-file";
import { CerberusPathsService } from "../../cerberus-paths";
import { AppLogHub } from "../../app-log-hub";
import { logger } from "../../logger";
import { CrossOverProvisionerLayer4 } from "./crossover-provisioner-layer-4";
import { toSimpleWinPath } from "./crossover-provisioner-shared";

export class CrossOverProvisionerLayer5 extends CrossOverProvisionerLayer4 {
  protected static async runBottleCommandWait(
    bottlesDir: string,
    bottleDir: string,
    installerPath: string,
    extraArgs: string[] = [],
    timeoutMs = 300_000
  ): Promise<number | null> {
    const wineBin = CrossOverDetector.getBinaryPath("wine");
    if (!wineBin) {
      throw new Error("BloodWine binary not found");
    }

    const winPath = toSimpleWinPath(installerPath, bottleDir);
    const winWorkDir = toSimpleWinPath(path.dirname(installerPath), bottleDir);
    const ext = path.extname(installerPath).toLowerCase();

    const args =
      ext === ".msi"
        ? [
            "--bottle",
            DEFAULT_BOTTLE_NAME,
            "--workdir",
            winWorkDir,
            "--wait-children",
            "--cx-app",
            "msiexec",
            "/i",
            winPath,
            ...extraArgs,
          ]
        : [
            "--bottle",
            DEFAULT_BOTTLE_NAME,
            "--workdir",
            winWorkDir,
            "--wait-children",
            "--cx-app",
            winPath,
            ...extraArgs,
          ];

    return await new Promise<number | null>((resolve, reject) => {
      const child = spawn(wineBin, args, {
        cwd: path.dirname(installerPath),
        env: {
          ...(process.env as Record<string, string>),
          CX_BOTTLE_PATH: bottlesDir,
          WINEPREFIX: bottleDir,
          CX_GRAPHICS_BACKEND: "d3dmetal",
          WINED3DMETAL: "1",
          DXVK: "0",
          WINEMSYNC: "1",
          WINEESYNC: "0",
          D3DM_ENABLE_METALFX: "1",
          D3DM_SUPPORT_DXR: "1",
          ROSETTA_ADVERTISE_AVX: "1",
          DXMT_ENABLE_NVEXT: "1",
          D3DM_MTL4: "1",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });

      const timer = setTimeout(() => {
        child.kill("SIGTERM");
        reject(new Error(`Timeout running ${path.basename(installerPath)}`));
      }, timeoutMs);

      child.stdout?.on("data", (buf: Buffer) => {
        const txt = buf.toString().trim();
        if (txt) AppLogHub.info("crossover", `[${DEFAULT_BOTTLE_NAME}] ${txt}`);
      });
      child.stderr?.on("data", (buf: Buffer) => {
        const txt = buf.toString().trim();
        if (txt) AppLogHub.warn("crossover", `[${DEFAULT_BOTTLE_NAME}] ${txt}`);
      });

      child.once("close", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
      child.once("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  public static async provisionHeadBottleDependencies(
    onProgress?: (progress: CrossOverProvisionProgress) => void
  ): Promise<HeadBottleDependenciesStatus> {
    const emit = (
      phase: CrossOverProvisionProgress["phase"],
      progress: number,
      message: string
    ) => {
      onProgress?.({ phase, progress, message });
      AppLogHub.info("crossover", `[${DEFAULT_BOTTLE_NAME}] ${message}`);
    };

    emit("configuring", 5, `Preparando ${DEFAULT_BOTTLE_NAME} (Default)...`);
    const bottleDir = await this.ensureBottle(DEFAULT_BOTTLE_NAME);
    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const statusBefore = await this.getHeadBottleDependenciesStatus();

    const cacheDir = await CerberusPathsService.getCrossOverToolsCacheDir();
    await fs.promises.mkdir(cacheDir, { recursive: true });

    const tasks: Array<{
      needed: boolean;
      label: string;
      filename: string;
      url: string;
      args: string[];
      basePct: number;
    }> = [
      {
        needed: !statusBefore.vcredist,
        label: "Visual C++ Redistributable 2015–2022 (x64)",
        filename: "vc_redist.x64.exe",
        url: "https://aka.ms/vs/17/release/vc_redist.x64.exe",
        args: ["/install", "/quiet", "/norestart"],
        basePct: 15,
      },
      {
        needed: !statusBefore.vcredist,
        label: "Visual C++ Redistributable 2015–2022 (x86)",
        filename: "vc_redist.x86.exe",
        url: "https://aka.ms/vs/17/release/vc_redist.x86.exe",
        args: ["/install", "/quiet", "/norestart"],
        basePct: 35,
      },
      {
        needed: !statusBefore.directx,
        label: "DirectX Runtime (End-User)",
        filename: "dxwebsetup.exe",
        url: "https://download.microsoft.com/download/1/7/1/1718CCC4-6315-4D8E-9543-8E28A4E18C4C/dxwebsetup.exe",
        args: ["/Q"],
        basePct: 55,
      },
      {
        needed: !statusBefore.steam,
        label: "Steam (Windows)",
        filename: "SteamSetup.exe",
        url: "https://cdn.cloudflare.steamstatic.com/client/installer/SteamSetup.exe",
        args: ["/S"],
        basePct: 72,
      },
      {
        needed: !statusBefore.epic,
        label: "Epic Games Launcher",
        filename: "EpicGamesLauncherInstaller.msi",
        url: "https://launcher-public-service-prod06.ol.epicgames.com/launcher/api/installer/download/EpicGamesLauncherInstaller.msi",
        args: ["/qn", "/norestart"],
        basePct: 88,
      },
    ];

    for (const task of tasks) {
      if (!task.needed) continue;
      const dest = path.join(cacheDir, task.filename);
      try {
        emit("downloading", task.basePct, `Baixando ${task.label}...`);
        await downloadToFile(task.url, dest, () => {});
        emit(
          "configuring",
          task.basePct + 6,
          `Instalando ${task.label} na ${DEFAULT_BOTTLE_NAME}...`
        );
        await this.runBottleCommandWait(bottlesDir, bottleDir, dest, task.args);
      } catch (err) {
        await removeFileQuietly(dest);
        logger.warn(
          `[BloodWine] Optional/dependency step warning for ${task.label}`,
          err
        );
        AppLogHub.warn(
          "crossover",
          `[${DEFAULT_BOTTLE_NAME}] Aviso em ${task.label}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    await this.configureBottleOptimalDefaults(bottleDir);
    const finalStatus = await this.getHeadBottleDependenciesStatus();
    emit("done", 100, `${DEFAULT_BOTTLE_NAME} (Default) configurada!`);
    return finalStatus;
  }
}
