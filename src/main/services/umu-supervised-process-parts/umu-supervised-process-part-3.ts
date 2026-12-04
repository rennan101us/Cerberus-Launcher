import { randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";
import { EPIC_LINUX_INVOCATION_ENV, EPIC_LINUX_MAX_LINE_BYTES, EPIC_LINUX_MAX_OUTPUT_BYTES, EPIC_LINUX_PROCESS_POLL_MS, EPIC_LINUX_TERMINATE_GRACE_MS, EPIC_LINUX_TERMINATE_TIMEOUT_MS } from "../epic/linux-runtime-constants.js";
import { failure, inspectLinuxInvocationProcesses, parseLinuxProcessIdentity, pause } from "./umu-supervised-process-part-1";
import type { SupervisedUmuOptions, UmuProcessHandle, ProcessIdentity } from "./umu-supervised-process-part-1";

export async function spawnSupervisedUmu(
  options: SupervisedUmuOptions
): Promise<UmuProcessHandle> {
  if (options.signal?.aborted) throw failure("operation-cancelled");
  const invocationId = randomUUID();
  const known = new Map<number, string>();
  let child: ChildProcess;
  try {
    child = (options.spawnProcess ?? spawn)(options.executable, options.args, {
      cwd: options.cwd,
      env: {
        ...options.environment,
        [EPIC_LINUX_INVOCATION_ENV]: invocationId,
      },
      detached: true,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw failure("compatibility-launch-failed");
  }
  let wrapperClosed = false;
  let stdout = "";
  let stderr = "";
  let bytes = 0;
  let outputFailure: unknown;
  let terminatePromise: Promise<void> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let scanner: ReturnType<typeof setInterval> | undefined;
  let treeExit: Promise<void> | undefined;
  const clearLifecycle = () => {
    clearTimeout(timeout);
    clearInterval(scanner);
    options.signal?.removeEventListener("abort", abort);
  };
  const pending = { stdout: "", stderr: "" };
  const decoders = {
    stdout: new StringDecoder("utf8"),
    stderr: new StringDecoder("utf8"),
  };
  const terminate = () => {
    terminatePromise ??= (async () => {
      if (process.platform !== "linux") {
        if (!wrapperClosed) child.kill("SIGKILL");
        await exited;
        return;
      }
      const deadline = Date.now() + EPIC_LINUX_TERMINATE_TIMEOUT_MS;
      const forceAt = Date.now() + EPIC_LINUX_TERMINATE_GRACE_MS;
      for (;;) {
        const closedBeforeSnapshot = wrapperClosed;
        const alive = await inspectLinuxInvocationProcesses(
          invocationId,
          known
        );
        if (!alive.length && closedBeforeSnapshot && wrapperClosed) return;
        const signal = Date.now() >= forceAt ? "SIGKILL" : "SIGTERM";
        for (const identity of alive) {
          try {
            const current = parseLinuxProcessIdentity(
              identity.pid,
              await fs.readFile(`/proc/${identity.pid}/stat`, "utf8")
            );
            if (current.startTime === identity.startTime)
              process.kill(identity.pid, signal);
          } catch (error) {
            if (
              !["ENOENT", "ESRCH"].includes(
                (error as NodeJS.ErrnoException).code ?? ""
              )
            )
              throw failure("cleanup-failed");
          }
        }
        // A vanished root PID may already have been reused while descendants
        // retain its pipes. Never signal that numeric PID without identity.
        if (Date.now() >= deadline) throw failure("cleanup-failed");
        await pause(EPIC_LINUX_PROCESS_POLL_MS);
      }
    })().then(clearLifecycle, (error) => {
      terminatePromise = undefined;
      throw error;
    });
    return terminatePromise;
  };
  const abort = () => {
    void terminate().catch(() => undefined);
  };
  const collect = (chunk: Buffer, stream: "stdout" | "stderr") => {
    // Output from authenticated games is drained, never retained or emitted.
    if (!options.captureOutput) return;
    bytes += chunk.length;
    if (bytes > EPIC_LINUX_MAX_OUTPUT_BYTES) {
      outputFailure ??= failure("invalid-response");
      abort();
      return;
    }
    const text = decoders[stream].write(chunk);
    if (stream === "stdout") stdout += text;
    else stderr += text;
    const lines = (pending[stream] + text).split(/[\r\n]/);
    pending[stream] = lines.pop() ?? "";
    if (Buffer.byteLength(pending[stream]) > EPIC_LINUX_MAX_LINE_BYTES) {
      outputFailure ??= failure("invalid-response");
      abort();
      return;
    }
    try {
      for (const line of lines) options.onLine?.(line);
    } catch {
      outputFailure ??= failure("invalid-response");
      abort();
    }
  };
  child.stdout?.on("data", (chunk: Buffer) => collect(chunk, "stdout"));
  child.stderr?.on("data", (chunk: Buffer) => collect(chunk, "stderr"));
  const exited = new Promise<{
    code: number | null;
    signal: NodeJS.Signals | null;
  }>((resolve) => {
    child.once("close", (code, signal) => {
      wrapperClosed = true;
      resolve({ code, signal });
    });
  });
  const output = exited.then(async () => {
    if (terminatePromise !== undefined) await terminatePromise;
    if (outputFailure) throw outputFailure;
    if (options.captureOutput) {
      for (const stream of ["stdout", "stderr"] as const) {
        const tail = decoders[stream].end();
        if (stream === "stdout") stdout += tail;
        else stderr += tail;
        if (pending[stream] || tail) options.onLine?.(pending[stream] + tail);
      }
    }
    return { stdout, stderr };
  });
  // The caller may only need the process handle; avoid unhandled rejections.
  void output.catch(() => undefined);
  const pid = await new Promise<number>((resolve, reject) => {
    child.once("spawn", () =>
      child.pid
        ? resolve(child.pid)
        : reject(failure("compatibility-launch-failed"))
    );
    child.once("error", () => reject(failure("compatibility-launch-failed")));
  });
  let rootStartTime: string | undefined;
  if (process.platform === "linux") {
    try {
      rootStartTime = parseLinuxProcessIdentity(
        pid,
        await fs.readFile(`/proc/${pid}/stat`, "utf8")
      ).startTime;
      known.set(pid, rootStartTime);
    } catch {
      /* A short process may have completed before the first snapshot. */
    }
    let scanning = false;
    scanner = setInterval(() => {
      if (scanning) return;
      scanning = true;
      void inspectLinuxInvocationProcesses(invocationId, known)
        .then((alive) => {
          if (wrapperClosed && !alive.length) clearInterval(scanner);
        })
        .catch(() => undefined)
        .finally(() => {
          scanning = false;
        });
    }, EPIC_LINUX_PROCESS_POLL_MS);
    scanner.unref();
  }
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) abort();
  if (options.timeoutMs)
    timeout = setTimeout(() => {
      outputFailure ??= failure("timeout");
      abort();
    }, options.timeoutMs);
  const waitForTreeExit = () => {
    treeExit ??= (async () => {
      for (;;) {
        if (terminatePromise !== undefined) await terminatePromise;
        if (outputFailure) throw outputFailure;
        if (options.signal?.aborted) throw failure("operation-cancelled");
        const closedBeforeSnapshot = wrapperClosed;
        let alive: ProcessIdentity[];
        try {
          alive =
            process.platform === "linux"
              ? await inspectLinuxInvocationProcesses(invocationId, known)
              : [];
        } catch (error) {
          // Privileged exec transitions can briefly protect /proc. An unknown
          // observation remains busy and is retried until the tool deadline.
          // It must never turn into successful closure or force a success path.
          if ((error as { code?: string }).code !== "cleanup-failed")
            throw error;
          await pause(EPIC_LINUX_PROCESS_POLL_MS);
          continue;
        }
        if (closedBeforeSnapshot && wrapperClosed && !alive.length) {
          clearLifecycle();
          return;
        }
        await pause(EPIC_LINUX_PROCESS_POLL_MS);
      }
    })();
    return treeExit;
  };
  // Keep timeout/cancellation supervision active after the wrapper exits.
  void waitForTreeExit().catch(() => undefined);
  return {
    pid,
    invocationId,
    rootStartTime,
    exited,
    output,
    waitForTreeExit,
    terminate,
  };
}
