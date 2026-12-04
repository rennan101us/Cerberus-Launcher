import fs from "node:fs";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NxPathsService } from "../nx-paths";

export const execFileAsync = promisify(execFile);

export const NX2A_ARCHIVE_URL =
  "https://github.com/shirai91/nx2android/archive/refs/heads/main.tar.gz";

export const NX2A_SYNC_SHA_FILE = ".nx2a_sync_sha";

export function findGitBin(): string {
  for (const p of [
    "/opt/homebrew/bin/git",
    "/usr/local/bin/git",
    "/usr/bin/git",
  ]) {
    if (fs.existsSync(p)) return p;
  }
  return "git";
}

export function buildGitEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: NxPathsService.getAugmentedPath(),
    HOME: process.env.HOME || os.homedir(),
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME || "Cerberus NxNative",
    GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL || "updater@cerberus.local",
    GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME || "Cerberus NxNative",
    GIT_COMMITTER_EMAIL:
      process.env.GIT_COMMITTER_EMAIL || "updater@cerberus.local",
  };
}

export async function runGit(
  args: string[],
  cwd?: string,
  timeout = 30000
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const git = findGitBin();
  try {
    const { stdout, stderr } = await execFileAsync(git, args, {
      cwd,
      timeout,
      env: buildGitEnv(),
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    return {
      ok: false,
      stdout: (e.stdout || "").trim(),
      stderr: (e.stderr || e.message || String(err)).trim(),
    };
  }
}
