import { app } from "electron";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { logger } from "@main/services/logger";

export interface GogdlRunOptions {
  onLine?: (line: string, stream: "stdout" | "stderr") => void;
  signal?: AbortSignal;
}

export interface GogdlRunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

const GOGDL_RELEASE_TAG = "v1.1.2";

function getGogdlAssetName(): string {
  if (process.platform === "darwin") {
    return process.arch === "arm64" ? "gogdl_macos_arm64" : "gogdl_macos_x86_64";
  }
  if (process.platform === "win32") return "gogdl.exe";
  return "gogdl_linux_x86_64";
}

export function getGogdlConfigDir(): string {
  const dir = path.join(app.getPath("userData"), "stores", "gogdl");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getGogdlAuthConfigPath(): string {
  return path.join(getGogdlConfigDir(), "auth.json");
}

export function getGogdlBinaryPath(): string {
  const packaged = app.isPackaged
    ? path.join(process.resourcesPath, "gogdl", "gogdl")
    : path.join(
        app.getAppPath(),
        "gogdl",
        process.platform,
        process.arch === "arm64" ? "arm64" : "x64",
        process.platform === "win32" ? "gogdl.exe" : "gogdl"
      );

  if (fs.existsSync(packaged)) return packaged;

  return path.join(
    getGogdlConfigDir(),
    process.platform === "win32" ? "gogdl.exe" : "gogdl"
  );
}

export async function ensureGogdlBinary(): Promise<string> {
  const binaryPath = getGogdlBinaryPath();
  if (fs.existsSync(binaryPath)) return binaryPath;

  const asset = getGogdlAssetName();
  const url = `https://github.com/Heroic-Games-Launcher/heroic-gogdl/releases/download/${GOGDL_RELEASE_TAG}/${asset}`;
  logger.info(`[GogdlCLI] Downloading heroic-gogdl from ${url}`);

  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok || !response.body) {
    throw new Error(`Falha ao baixar heroic-gogdl (${response.status})`);
  }

  fs.mkdirSync(path.dirname(binaryPath), { recursive: true });
  const tempPath = `${binaryPath}.tmp`;
  await pipeline(
    Readable.fromWeb(response.body as never),
    fs.createWriteStream(tempPath)
  );
  if (process.platform !== "win32") {
    fs.chmodSync(tempPath, 0o755);
  }
  fs.renameSync(tempPath, binaryPath);
  return binaryPath;
}

export async function runGogdl(
  args: string[],
  options: GogdlRunOptions = {}
): Promise<GogdlRunResult> {
  options.signal?.throwIfAborted();
  const binary = await ensureGogdlBinary();

  return new Promise((resolve, reject) => {
    const fullArgs = ["--auth-config-path", getGogdlAuthConfigPath(), ...args];
    const child: ChildProcess = spawn(binary, fullArgs, {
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

export async function downloadWithGogdl(params: {
  gameId: string;
  installPath: string;
  platform?: "windows" | "osx" | "linux";
  onLine?: (line: string) => void;
  signal?: AbortSignal;
}): Promise<GogdlRunResult> {
  const platform = params.platform ?? "windows";
  fs.mkdirSync(params.installPath, { recursive: true });
  return runGogdl(
    [
      "download",
      params.gameId,
      "--platform",
      platform,
      "--path",
      params.installPath,
    ],
    {
      signal: params.signal,
      onLine: (line) => params.onLine?.(line),
    }
  );
}
