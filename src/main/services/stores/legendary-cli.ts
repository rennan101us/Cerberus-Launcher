import { app } from "electron";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface LegendaryRunOptions {
  onLine?: (line: string, stream: "stdout" | "stderr") => void;
  signal?: AbortSignal;
}

export interface LegendaryRunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export function getLegendaryBinaryPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "legendary", "legendary");
  }
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  return path.join(app.getAppPath(), "legendary", "darwin", arch, "legendary");
}

export function getLegendaryConfigDir(): string {
  const dir = path.join(app.getPath("userData"), "stores", "legendary");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function spawnLegendary(
  args: string[],
  options: LegendaryRunOptions = {}
): Promise<LegendaryRunResult> {
  return new Promise((resolve, reject) => {
    options.signal?.throwIfAborted();
    const binary = getLegendaryBinaryPath();
    if (!fs.existsSync(binary)) {
      reject(new Error(`legendary binary not found at ${binary}`));
      return;
    }

    const child: ChildProcess = spawn(binary, args, {
      env: { ...process.env, LEGENDARY_CONFIG_PATH: getLegendaryConfigDir() },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    const buffers = { stdout: "", stderr: "" };

    const feed = (stream: "stdout" | "stderr", chunk: Buffer) => {
      const text = chunk.toString("utf8");
      if (stream === "stdout") stdout += text;
      else stderr += text;
      if (!options.onLine) return;
      buffers[stream] += text;
      const parts = buffers[stream].split(/[\r\n]+/);
      buffers[stream] = parts.pop() ?? "";
      for (const line of parts) {
        if (line.trim()) options.onLine(line, stream);
      }
    };

    child.stdout?.on("data", (chunk: Buffer) => feed("stdout", chunk));
    child.stderr?.on("data", (chunk: Buffer) => feed("stderr", chunk));
    const abort = () => child.kill("SIGTERM");
    options.signal?.addEventListener("abort", abort, { once: true });
    child.on("error", reject);
    child.on("close", (code) => {
      options.signal?.removeEventListener("abort", abort);
      resolve({ code, stdout, stderr });
    });
  });
}

const activeCommands = new Map<AbortController, Promise<LegendaryRunResult>>();
let loggingOut = false;

export async function runLegendary(args: string[], options: LegendaryRunOptions = {}) {
  if (loggingOut) throw new Error("Epic Games logout is in progress");
  const controller = new AbortController();
  const signal = options.signal
    ? AbortSignal.any([controller.signal, options.signal])
    : controller.signal;
  const command = spawnLegendary(args, { ...options, signal });
  activeCommands.set(controller, command);
  try {
    return await command;
  } finally {
    activeCommands.delete(controller);
  }
}

export async function logoutLegendary<T>(
  prepare: () => Promise<void>,
  complete: () => Promise<T>
): Promise<T> {
  if (loggingOut) throw new Error("Epic Games logout is in progress");
  loggingOut = true;
  try {
    const commands = [...activeCommands];
    for (const [controller] of commands) controller.abort();
    await Promise.allSettled(commands.map(([, command]) => command));
    await prepare();
    const result = await spawnLegendary(["auth", "--delete"]);
    if (result.code !== 0) throw new Error("Legendary could not disconnect the Epic Games account");
    return await complete();
  } finally {
    loggingOut = false;
  }
}
