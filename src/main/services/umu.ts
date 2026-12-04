import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { is } from "@electron-toolkit/utils";
import { logger } from "./logger";
import { resolveLaunchCommand } from "@main/helpers/resolve-launch-command";
import { UmuEarlyExitError, observeUmuLaunch, type UmuStatusListener } from "./umu-launch-monitor";
import { getFileSize } from "./umu-output-monitor";
import { UmuLayer2 } from "./umu-parts/umu-layer-2";
import { getUmuLogPath, appendUmuLogHeader, getUmuBinaryPath, getCompatiblePythonPath, ensureExecutablePermission, shellQuote } from "./umu-parts/umu-shared";
export * from "./umu-parts/umu-shared";

export class Umu extends UmuLayer2 {
  public static async launchExecutable(
    executablePath: string,
    launchParameters: string[] = [],
    options?: {
      winePrefixPath?: string | null;
      protonPath?: string | null;
      gameId?: string | null;
      launchOptions?: string | null;
      useMangohud?: boolean;
      useGamemode?: boolean;
      onStatus?: UmuStatusListener;
      wasGameDetected?: () => boolean;
      onExit?: (exitCode: number | null) => void;
    }
  ): Promise<number | undefined> {
    const QUICK_EXIT_THRESHOLD_MS = 3000;
    const workingDirectory = path.dirname(executablePath);
    const umuLogPath = getUmuLogPath(options?.gameId);
    const umuBinaryPath = getUmuBinaryPath();
    const pythonPath = getCompatiblePythonPath();
    const executableToSpawn = pythonPath ?? umuBinaryPath;
    const executableArgs = pythonPath
      ? [umuBinaryPath, executablePath, ...launchParameters]
      : [executablePath, ...launchParameters];
    const resolvedLaunchCommand = resolveLaunchCommand({
      baseCommand: executableToSpawn,
      baseArgs: executableArgs,
      launchOptions: options?.launchOptions,
      wrapperCommands: [...(options?.useGamemode ? ["gamemoderun"] : [])],
    });

    fs.mkdirSync(path.dirname(umuLogPath), { recursive: true });
    ensureExecutablePermission(umuBinaryPath);

    const launchEnv = {
      PROTON_LOG: "1",
      ...(options?.gameId ? { GAMEID: `umu-${options.gameId}` } : {}),
      ...(options?.winePrefixPath
        ? { WINEPREFIX: options.winePrefixPath }
        : {}),
      ...(options?.protonPath ? { PROTONPATH: options.protonPath } : {}),
      ...(options?.useMangohud ? { MANGOHUD: "1" } : {}),
      ...resolvedLaunchCommand.env,
    };

    const envCommandPart = Object.entries(launchEnv)
      .map(([key, value]) => `${key}=${shellQuote(value)}`)
      .join(" ");
    const argsCommandPart = resolvedLaunchCommand.args
      .map(shellQuote)
      .join(" ");
    const launchCommand = `${envCommandPart} ${shellQuote(resolvedLaunchCommand.command)}${
      argsCommandPart ? ` ${argsCommandPart}` : ""
    }`;

    const launchHeader =
      `\n[${new Date().toISOString()}] Launching with umu-run\n` +
      `Command: ${launchCommand}\n`;

    appendUmuLogHeader(umuLogPath, launchHeader);

    logger.info("Launching game with umu-run", {
      command: launchCommand,
      umuBinaryPath,
      pythonPath,
      cwd: workingDirectory,
      env: launchEnv,
      umuLogPath,
    });

    const shouldPipeToTerminal = is.dev;
    const logStartOffset = getFileSize(umuLogPath);
    const logFileDescriptor = shouldPipeToTerminal
      ? null
      : fs.openSync(umuLogPath, "a");

    try {
      const child = spawn(
        resolvedLaunchCommand.command,
        resolvedLaunchCommand.args,
        {
          detached: true,
          stdio: shouldPipeToTerminal
            ? "inherit"
            : ["ignore", logFileDescriptor, logFileDescriptor],
          shell: false,
          cwd: workingDirectory,
          env: {
            ...process.env,
            ...launchEnv,
          },
        }
      );

      if (options?.onExit) child.once("exit", options.onExit);

      await observeUmuLaunch({
        child,
        umuLogPath: shouldPipeToTerminal ? null : umuLogPath,
        logStartOffset,
        quickExitThresholdMs: QUICK_EXIT_THRESHOLD_MS,
        onStatus: options?.onStatus,
        wasGameDetected: options?.wasGameDetected,
        onLateFailure: (failure) =>
          logger.error("umu-run failed after the game launch started", {
            ...failure,
            umuLogPath,
          }),
      });
      child.unref();
      return child.pid;
    } catch (error) {
      const logLine =
        error instanceof UmuEarlyExitError
          ? error.message
          : `Failed to spawn umu-run (${resolvedLaunchCommand.command}): ${String(error)}`;
      fs.appendFileSync(
        umuLogPath,
        `[${new Date().toISOString()}] ${logLine}\n`
      );
      throw error;
    } finally {
      if (logFileDescriptor !== null) fs.closeSync(logFileDescriptor);
    }
  }
}
