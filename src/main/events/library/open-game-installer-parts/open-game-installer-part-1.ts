import { shell } from "electron";
import { spawn } from "node:child_process";
import { logger, Umu } from "@main/services";
import { UmuEarlyExitError } from "@main/services/umu-launch-monitor";

import type { GameShop } from "@types";

export interface InstallerLaunchOptions {
  shop?: GameShop;
  gameId?: string;
  installRootDir?: string;
  winePrefixPath?: string | null;
  protonPath?: string | null;
  onExit: (exitCode: number | null) => void;
  onCancel: () => void;
  onUntrackedLaunch: () => void;
}

export interface InstallerLaunchResult {
  launched: boolean;
  tracked: boolean;
  unavailable?: "bottle-busy" | "missing";
}

export const UAC_DECLINED_EXIT_CODE = 1223;

export const SUCCESS_EXIT_CODES = new Set([0, 1641, 3010]);

export const INSTALLER_STARTED_MARKER = "HYDRA_INSTALLER_STARTED";

export const INSTALLER_EXIT_MARKER = "HYDRA_INSTALLER_EXIT=";

export const QUICK_INSTALLER_EXIT_MS = 15_000;

export const MAX_INSTALLER_TRACKING_MS = 2 * 60 * 60_000;

export const ELEVATION_ERROR_CODES = new Set(["EACCES", "UNKNOWN"]);

export const runningInstallers = new Map<string, number>();

export const releaseRunningInstaller = (
  gameKey: string,
  installerStartedAt: number
) => {
  if (runningInstallers.get(gameKey) === installerStartedAt) {
    runningInstallers.delete(gameKey);
  }
};

export const isSuccessfulExit = (exitCode: number | null) =>
  exitCode !== null && SUCCESS_EXIT_CODES.has(exitCode);

export const ELEVATED_INSTALLER_COMMAND = [
  "$ErrorActionPreference = 'Stop'",
  "try {",
  "$info = New-Object System.Diagnostics.ProcessStartInfo",
  "$info.FileName = $env:HYDRA_INSTALLER_PATH",
  "$info.WorkingDirectory = [System.IO.Path]::GetDirectoryName($env:HYDRA_INSTALLER_PATH)",
  "$info.Verb = 'runas'",
  "$info.UseShellExecute = $true",
  "$installer = [System.Diagnostics.Process]::Start($info)",
  `Write-Output '${INSTALLER_STARTED_MARKER}'`,
  `if ($installer) { $installer.WaitForExit(); Write-Output ('${INSTALLER_EXIT_MARKER}' + $installer.ExitCode) }`,
  "} catch {",
  "$failure = $_.Exception.GetBaseException()",
  `if ($failure.NativeErrorCode -eq ${UAC_DECLINED_EXIT_CODE}) { Write-Output '${INSTALLER_EXIT_MARKER}${UAC_DECLINED_EXIT_CODE}' } else { Write-Output $failure.Message }`,
  "}",
].join("; ");

export interface SpawnInstallerResult {
  spawned: boolean;
  errorCode: string | null;
}

export interface SpawnInstallerConfig {
  command: string;
  args: string[];
  failureMessage: string;
  onExit: (code: number | null, output: string) => void;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  captureOutput?: boolean;
}

export const spawnInstaller = async ({
  command,
  args,
  failureMessage,
  onExit,
  env,
  cwd,
  captureOutput = false,
}: SpawnInstallerConfig): Promise<SpawnInstallerResult> => {
  return await new Promise<SpawnInstallerResult>((resolve) => {
    let child: ReturnType<typeof spawn>;
    let output = "";

    try {
      child = spawn(command, args, {
        detached: !captureOutput,
        stdio: captureOutput ? ["ignore", "pipe", "pipe"] : "ignore",
        shell: false,
        windowsHide: captureOutput,
        env: env ?? process.env,
        cwd,
      });
    } catch (error) {
      logger.error(failureMessage, error);
      resolve({
        spawned: false,
        errorCode: (error as NodeJS.ErrnoException).code ?? null,
      });
      return;
    }

    const appendOutput = (chunk: Buffer) => {
      output += chunk.toString();
    };
    child.stdout?.on("data", appendOutput);
    child.stderr?.on("data", appendOutput);

    child.once("spawn", () => {
      child.once("close", (code) => onExit(code, output.trim()));
      if (!captureOutput) child.unref();
      resolve({ spawned: true, errorCode: null });
    });

    child.once("error", (error: NodeJS.ErrnoException) => {
      logger.error(failureMessage, error);
      resolve({ spawned: false, errorCode: error.code ?? null });
    });
  });
};

export const openPathAndCheck = async (filePath: string): Promise<boolean> => {
  const openError = await shell.openPath(filePath);
  return openError.length === 0;
};

export const readOutputLines = (output: string) => output.split(/\r?\n/);

export const readInstallerExitCode = (output: string) => {
  const markerLine = readOutputLines(output).find((line) =>
    line.startsWith(INSTALLER_EXIT_MARKER)
  );

  return markerLine
    ? Number(markerLine.slice(INSTALLER_EXIT_MARKER.length))
    : null;
};

export const handleElevatedInstallerExit = async (
  code: number | null,
  output: string,
  filePath: string,
  options: InstallerLaunchOptions
) => {
  logger.info(
    `[GameInstaller] PowerShell exited with code ${code}: ${output || "no output"}`
  );

  const installerExitCode = readInstallerExitCode(output);
  if (installerExitCode !== null) return options.onExit(installerExitCode);

  if (readOutputLines(output).includes(INSTALLER_STARTED_MARKER)) {
    logger.info(
      `[GameInstaller] Started ${filePath} with elevation but could not wait for it`
    );
    return options.onUntrackedLaunch();
  }

  logger.error("Failed to launch game installer with elevation");

  if (await openPathAndCheck(filePath)) {
    logger.info(`[GameInstaller] Opened ${filePath} untracked`);
    return options.onUntrackedLaunch();
  }

  logger.error(`[GameInstaller] Could not open ${filePath}`);
  options.onCancel();
};

export const launchInstallerElevated = async (
  filePath: string,
  options: InstallerLaunchOptions
) =>
  spawnInstaller({
    command: "powershell.exe",
    args: [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      ELEVATED_INSTALLER_COMMAND,
    ],
    failureMessage: "Failed to execute game installer with elevation",
    onExit: (code, output) =>
      void handleElevatedInstallerExit(code, output, filePath, options).catch(
        (error) => {
          logger.error("Failed to handle the elevated installer exit", error);
        }
      ),
    env: { ...process.env, HYDRA_INSTALLER_PATH: filePath },
    captureOutput: true,
  });

export const launchInstallerWithUmu = async (
  filePath: string,
  options: InstallerLaunchOptions
) => {
  let launched = false;

  try {
    await Umu.launchExecutable(filePath, [], {
      gameId: options.gameId,
      winePrefixPath: options.winePrefixPath,
      protonPath: options.protonPath,
      onExit: (exitCode) => {
        if (launched) options.onExit(exitCode);
      },
    });
  } catch (error) {
    if (!(error instanceof UmuEarlyExitError) || error.failureMessage) {
      throw error;
    }

    logger.info(
      `[GameInstaller] Installer exited early under umu-run: ${error.message}`
    );
    options.onExit(error.code);
    return;
  }

  launched = true;
};

export const trackedLaunch = (
  filePath: string,
  method: string
): InstallerLaunchResult => {
  logger.info(`[GameInstaller] Launched ${filePath} ${method}`);
  return { launched: true, tracked: true };
};

export const openUntracked = async (
  filePath: string
): Promise<InstallerLaunchResult> => {
  const launched = await openPathAndCheck(filePath);

  if (launched) logger.info(`[GameInstaller] Opened ${filePath} untracked`);
  else logger.error(`[GameInstaller] Could not open ${filePath}`);

  return { launched, tracked: false };
};
