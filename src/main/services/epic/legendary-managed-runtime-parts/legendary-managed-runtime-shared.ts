import { createHash } from "node:crypto";
import { spawn, execFile, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import type { EpicLocalOwner, EpicInstallPlatform, EpicInstallError } from "../../../../types/epic-managed.types";
import type { EpicConnectedConnection } from "../../../../types/epic-integration.types";
import type { EpicAuthContext } from "../integration-core";
import type { EpicSessionProvider } from "../session-provider";
import { EpicIntegrationError } from "../auth-protocol.js";
import { EPIC_LEGENDARY_MAX_OUTPUT_BYTES } from "../legendary-auth.js";
import { EPIC_DOWNLOAD_STALL_TIMEOUT_MS, EPIC_PROCESS_MAX_LINE_BYTES, EPIC_PROCESS_TERMINATION_TIMEOUT_MS, EPIC_SYNC_MAX_OUTPUT_BYTES } from "../constants.js";
import { getManagedEpicProcessCommand } from "../windows-process-job.js";
import { type EpicManagedCommand } from "../target-runtime.js";
import { markEpicTiming, withEpicTiming } from "../timing.js";

export const commandTiming = (args: string[]) => {
  let index = args[0] === "--api-timeout" ? 2 : 0;
  if (args[index] === "-y") index++;
  const command = args[index];
  return command === "list" || command === "info" || command === "install"
    ? command
    : "other";
};

export class EpicManagedError extends Error {
  constructor(public readonly code: EpicInstallError) {
    super(code);
    this.name = "EpicManagedError";
  }
}

export class EpicManagedSpawnError extends EpicManagedError {
  constructor(public readonly nativeCode?: string) {
    super("process-failed");
  }
}

export function epicManagedErrorCode(error: unknown): EpicInstallError {
  if (
    error instanceof EpicManagedError ||
    error instanceof EpicIntegrationError
  )
    return error.code;
  if (error && typeof error === "object" && "isAxiosError" in error) {
    const response = "response" in error ? error.response : null;
    if (
      response &&
      typeof response === "object" &&
      "status" in response &&
      response.status === 401
    )
      return "hydra-auth-required";
    return "network";
  }
  return "process-failed";
}

export const classifyLegendaryFailure = (stderr: string): EpicInstallError => {
  const managed = /^HYDRA_MANAGED_ERROR:([a-z-]+)$/m.exec(stderr)?.[1];
  if (
    managed &&
    [
      "session-expired",
      "invalid-artifact",
      "not-installable",
      "external-launcher-required",
      "invalid-response",
      "network",
      "operation-cancelled",
      "update-required",
      "installation-missing",
    ].includes(managed)
  )
    return managed as EpicInstallError;
  if (
    /Game is out of date|please update (?:the game|before launching)/i.test(
      stderr
    )
  )
    return "update-required";
  if (
    /Log ?in failed|Failed to login|Authentication failed|Invalid refresh token/i.test(
      stderr
    )
  )
    return "session-expired";
  if (
    /ConnectionError|ReadTimeout|Failed to establish a new connection/i.test(
      stderr
    )
  )
    return "network";
  if (/not enough (?:free |disk )?space|insufficient disk space/i.test(stderr))
    return "insufficient-space";
  return "process-failed";
};

export interface EpicManagedTarget {
  auth: EpicAuthContext;
  connection: EpicConnectedConnection;
  owner: EpicLocalOwner;
  artifactId: string;
  platform: EpicInstallPlatform;
  localOnly?: true;
}

export const epicOwnerMatches = (left: EpicLocalOwner, right: EpicLocalOwner) =>
  left.environment === right.environment &&
  left.userId === right.userId &&
  left.epicAccountId === right.epicAccountId;

export function managedWorkspacePath(
  userData: string,
  owner: EpicLocalOwner,
  artifactId: string,
  platform: EpicInstallPlatform
) {
  const hash = (value: unknown) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
  return path.join(
    userData,
    "epic-managed",
    hash([owner.environment, owner.userId, owner.epicAccountId]),
    hash([artifactId, platform])
  );
}

export class LegendaryLineDecoder {
  private readonly decoder = new StringDecoder("utf8");
  private pending = "";
  constructor(private readonly onLine: (line: string) => void) {}
  push(chunk: Buffer) {
    this.pending += this.decoder.write(chunk);
    this.flush(false);
  }
  end() {
    this.pending += this.decoder.end();
    this.flush(true);
  }
  private flush(final: boolean) {
    const parts = this.pending.split(/[\r\n]/);
    this.pending = parts.pop() ?? "";
    for (const line of parts) {
      if (Buffer.byteLength(line) > EPIC_PROCESS_MAX_LINE_BYTES)
        throw new EpicManagedError("invalid-response");
      if (line) this.onLine(line);
    }
    if (Buffer.byteLength(this.pending) > EPIC_PROCESS_MAX_LINE_BYTES)
      throw new EpicManagedError("invalid-response");
    if (final && this.pending) {
      this.onLine(this.pending);
      this.pending = "";
    }
  }
}

export interface ProcessOptions {
  signal: AbortSignal;
  timeout?: number;
  maxOutputBytes?: number;
  streaming?: boolean;
  onLine?: (line: string) => void;
  spawnProcess?: typeof spawn;
  env?: NodeJS.ProcessEnv;
  successExitCodes?: number[];
  supervisorDirectory?: string;
}

export let managedSupervisorDirectory = path.resolve(
  "legendary",
  "win32",
  process.arch
);

export function configureManagedEpicProcessSupervisor(directory: string) {
  managedSupervisorDirectory = directory;
}

export async function executeManagedLegendary(
  binary: string,
  args: string[],
  directory: string,
  options: ProcessOptions
): Promise<{ stdout: string; stderr: string }> {
  if (options.signal.aborted) throw new EpicManagedError("operation-cancelled");
  const jobDirectory =
    process.platform === "win32" && !options.spawnProcess
      ? await withEpicTiming("process.windows.job-directory", () =>
          fs.mkdtemp(path.join(os.tmpdir(), "hydra-epic-process-"))
        )
      : null;
  const cancellation = jobDirectory ? path.join(jobDirectory, "cancel") : null;
  if (jobDirectory) await fs.chmod(jobDirectory, 0o700);
  try {
    const command =
      jobDirectory && cancellation
        ? await withEpicTiming("process.windows.supervisor-request", () =>
            getManagedEpicProcessCommand(
              options.supervisorDirectory ?? managedSupervisorDirectory,
              binary,
              args,
              cancellation
            )
          )
        : { binary, args };
    return await withEpicTiming(
      jobDirectory ? "process.native-supervisor" : "process.legendary",
      () =>
        new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
          let child: ChildProcess;
          try {
            markEpicTiming("process.spawn.requested");
            child = (options.spawnProcess ?? spawn)(
              command.binary,
              command.args,
              {
                shell: false,
                windowsHide: true,
                detached: process.platform !== "win32",
                stdio: ["ignore", "pipe", "pipe"],
                env: {
                  ...process.env,
                  ...options.env,
                  LEGENDARY_CONFIG_PATH:
                    process.platform === "win32"
                      ? path.toNamespacedPath(directory)
                      : directory,
                },
              }
            );
            child.once("spawn", () => markEpicTiming("process.spawned"));
          } catch {
            reject(new EpicManagedError("process-failed"));
            return;
          }
          let stdout = "";
          let stderr = "";
          let bytes = 0;
          let hasStdout = false;
          let hasStderr = false;
          let failure: unknown;
          let stopped = false;
          let stopping: Promise<void> | undefined;
          let timeout: ReturnType<typeof setTimeout> | undefined;
          let activityTimer: ReturnType<typeof setTimeout> | undefined;
          let completeClose!: () => void;
          const closed = new Promise<void>((done) => {
            completeClose = done;
          });
          const closeDeadline = async () => {
            let deadline: ReturnType<typeof setTimeout> | undefined;
            try {
              await Promise.race([
                closed,
                new Promise<never>((_, fail) => {
                  deadline = setTimeout(
                    () => fail(new EpicManagedError("cleanup-failed")),
                    EPIC_PROCESS_TERMINATION_TIMEOUT_MS
                  );
                }),
              ]);
            } finally {
              clearTimeout(deadline);
            }
          };
          const stopTree = async () => {
            if (stopped) return;
            if (cancellation) {
              await fs.writeFile(cancellation, "cancel", { mode: 0o600 });
            } else if (child.pid) {
              try {
                if (process.platform === "win32") {
                  const killer = path.win32.join(
                    process.env.SystemRoot || String.raw`C:\Windows`,
                    "System32",
                    "taskkill.exe"
                  );
                  await new Promise<void>((done, fail) =>
                    execFile(
                      killer,
                      ["/PID", String(child.pid), "/T", "/F"],
                      {
                        windowsHide: true,
                        shell: false,
                        timeout: EPIC_PROCESS_TERMINATION_TIMEOUT_MS,
                        maxBuffer: EPIC_LEGENDARY_MAX_OUTPUT_BYTES,
                      },
                      (error) =>
                        error
                          ? fail(new EpicManagedError("cleanup-failed"))
                          : done()
                    )
                  );
                } else process.kill(-child.pid, "SIGKILL");
              } catch (error) {
                if (
                  !stopped &&
                  (error as NodeJS.ErrnoException).code !== "ESRCH"
                )
                  throw error;
              }
            }
            try {
              await closeDeadline();
            } catch {
              // A delayed termination keeps the process lease and workspace occupied.
              // Never clear credentials or release a slot while a job can still run.
              await closed;
            }
          };
          const interrupt = (error: unknown) => {
            failure ??= error;
            stopping ??= stopTree();
            void stopping.catch((cleanupError) => {
              failure = cleanupError;
            });
          };
          const abort = () =>
            interrupt(new EpicManagedError("operation-cancelled"));
          const touch = () => {
            if (!options.streaming) return;
            clearTimeout(activityTimer);
            activityTimer = setTimeout(
              () => interrupt(new EpicManagedError("timeout")),
              EPIC_DOWNLOAD_STALL_TIMEOUT_MS
            );
          };
          const line = (value: string) => {
            options.onLine?.(value);
          };
          const outDecoder = new LegendaryLineDecoder(line);
          const errDecoder = new LegendaryLineDecoder(line);
          const rawOutDecoder = new StringDecoder("utf8");
          const rawErrDecoder = new StringDecoder("utf8");
          const collect = (chunk: Buffer, output: "stdout" | "stderr") => {
            try {
              if (output === "stdout" && !hasStdout) {
                hasStdout = true;
                markEpicTiming("process.first-stdout", { first: true });
              } else if (output === "stderr" && !hasStderr) {
                hasStderr = true;
                markEpicTiming("process.first-stderr", { first: true });
              }
              touch();
              bytes += chunk.length;
              if (options.streaming) {
                (output === "stdout" ? outDecoder : errDecoder).push(chunk);
                if (output === "stderr")
                  stderr = (stderr + chunk.toString("utf8")).slice(
                    -EPIC_LEGENDARY_MAX_OUTPUT_BYTES
                  );
                // Streaming commands do not expose diagnostic logs or auth material.
              } else {
                if (
                  bytes > (options.maxOutputBytes ?? EPIC_SYNC_MAX_OUTPUT_BYTES)
                )
                  throw new EpicManagedError("invalid-response");
                if (output === "stdout") stdout += rawOutDecoder.write(chunk);
                else stderr += rawErrDecoder.write(chunk);
              }
            } catch (error) {
              interrupt(error);
            }
          };
          child.stdout?.on("data", (chunk: Buffer) => collect(chunk, "stdout"));
          child.stderr?.on("data", (chunk: Buffer) => collect(chunk, "stderr"));
          child.once("error", (error: NodeJS.ErrnoException) => {
            failure ??= new EpicManagedSpawnError(error.code);
          });
          child.once("close", (code) => {
            markEpicTiming("process.closed", { bytes });
            stopped = true;
            completeClose();
            clearTimeout(timeout);
            clearTimeout(activityTimer);
            options.signal.removeEventListener("abort", abort);
            try {
              if (options.streaming) {
                outDecoder.end();
                errDecoder.end();
              } else {
                stdout += rawOutDecoder.end();
                stderr += rawErrDecoder.end();
              }
            } catch (error) {
              failure ??= error;
            }
            void (stopping ?? Promise.resolve()).then(() => {
              if (failure) reject(failure);
              else if (/HYDRA_PROCESS_SPAWN_ERROR:(\d+)/.test(stderr)) {
                const native = Number(
                  /HYDRA_PROCESS_SPAWN_ERROR:(\d+)/.exec(stderr)![1]
                );
                reject(
                  new EpicManagedSpawnError(
                    [5, 740].includes(native)
                      ? "EACCES"
                      : native === 2
                        ? "ENOENT"
                        : "UNKNOWN"
                  )
                );
              } else if (
                code === null ||
                !(options.successExitCodes ?? [0]).includes(code)
              )
                reject(new EpicManagedError(classifyLegendaryFailure(stderr)));
              else resolve({ stdout, stderr });
            }, reject);
          });
          options.signal.addEventListener("abort", abort, { once: true });
          if (options.signal.aborted) abort();
          else {
            touch();
            if (options.timeout)
              timeout = setTimeout(
                () => interrupt(new EpicManagedError("timeout")),
                options.timeout
              );
          }
        }),
      { command: commandTiming(args), streaming: Boolean(options.streaming) }
    );
  } finally {
    if (jobDirectory)
      await withEpicTiming("process.windows.cleanup", () =>
        fs.rm(jobDirectory, { recursive: true, force: true })
      );
  }
}

export interface ManagedRuntimeOptions {
  userData: string;
  binary: () => Promise<string>;
  session: Pick<EpicSessionProvider, "useBundle" | "useLocalIdentity"> &
    Partial<Pick<EpicSessionProvider, "accessSnapshot">>;
  managedCommand?: () => Promise<EpicManagedCommand>;
  supervisorDirectory?: string;
  current: (target: EpicManagedTarget) => boolean;
  execute?: typeof executeManagedLegendary;
}
