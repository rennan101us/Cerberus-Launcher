import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { downloadsSublevel, gamesSublevel } from "@main/level";
import { FILE_EXTENSIONS_TO_EXTRACT } from "@shared";
import type { Download, MacNativeDownloadOption } from "@types";
import { releaseDownloadExtraction, reserveDownloadExtraction } from "../../download/download-extraction-lock";
import { GameFilesManager } from "../../game-files-manager";
import { updateGameRecord } from "../../game-record-updater";
import { findLibraryGameMatches, isLibraryGamePlayable, playLibraryGame } from "../tools/agent-library-games";
import type { PrepareGameTask } from "./prepare-game-task";

const runFile = promisify(execFile);

const inside = (root: string, file: string) => {
  const relative = path.relative(root, file);
  return relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
};

export async function validMacBundle(bundle?: string | null): Promise<boolean> {
  if (process.platform !== "darwin" || !bundle || !bundle.toLowerCase().endsWith(".app")) return false;

  try {
    const root = await realpath(bundle);
    const { stdout } = await runFile("/usr/bin/plutil", [
      "-extract", "CFBundleExecutable", "raw", "-o", "-", path.join(root, "Contents", "Info.plist"),
    ], { timeout: 1_000, maxBuffer: 4096 });
    const name = stdout.trim();
    if (!name || name !== path.basename(name)) return false;
    const executable = await realpath(path.join(root, "Contents", "MacOS", name));
    if (!inside(root, executable) || !(await stat(executable)).isFile()) return false;
    await access(executable, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function installedChoices(title: string) {
  const matches = await findLibraryGameMatches(title, true);
  return matches.filter(({ installed }) => installed).map(({ id, title, detail }) => ({
    id, title, detail, installed: true,
  }));
}

export const sourceFingerprint = (source: MacNativeDownloadOption) =>
  createHash("sha256").update(JSON.stringify([
    source.id, source.source, source.url, source.detailUrl, source.fileSize,
  ])).digest("hex");

export function directMacSource(source: MacNativeDownloadOption): boolean {
  try {
    const url = new URL(source.url);
    return !source.isTorrent && url.protocol === "https:" && !url.username && !url.password &&
      !["mega.nz", "mega.co.nz"].some((host) => url.hostname === host || url.hostname.endsWith("." + host));
  } catch {
    return false;
  }
}

async function packagePath(download: Download): Promise<string | null> {
  if (!download.folderName) return null;
  try {
    const base = await realpath(download.downloadPath);
    const target = await realpath(path.resolve(base, download.folderName));
    return inside(base, target) ? target : null;
  } catch {
    return null;
  }
}

async function findBundle(root: string): Promise<string | null> {
  const pending = [{ directory: root, depth: 0 }];
  const bundles: string[] = [];
  let inspected = 0;
  while (pending.length && inspected < 500) {
    const { directory, depth } = pending.shift()!;
    inspected++;
    if (directory.toLowerCase().endsWith(".app")) {
      if (await validMacBundle(directory)) bundles.push(directory);
      if (bundles.length > 1) return null;
      continue;
    }
    if (depth >= 4 || !(await stat(directory)).isDirectory()) continue;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith(".")) {
        if (pending.length >= 500) return null;
        pending.push({ directory: path.join(directory, entry.name), depth: depth + 1 });
      }
    }
  }
  return pending.length === 0 && bundles.length === 1 ? bundles[0] : null;
}

export async function extractPortableGame(
  gameKey: string,
  download: Download
): Promise<"extracted" | "manual" | "failed"> {
  const target = await packagePath(download);
  if (!target) return "manual";
  const archive = (await stat(target)).isFile();
  if (archive && !FILE_EXTENSIONS_TO_EXTRACT.some((ext) => target.toLowerCase().endsWith(ext))) {
    return "manual";
  }

  if (!reserveDownloadExtraction(gameKey)) return "manual";
  const manager = new GameFilesManager(download.shop, download.objectId);
  let started = false;
  try {
    const latest = await downloadsSublevel.get(gameKey);
    if (latest?.timestamp !== download.timestamp || latest.agentPreparationId !== download.agentPreparationId ||
        latest.extracting || latest.status !== "complete") return "manual";
    await downloadsSublevel.put(gameKey, { ...latest, extracting: true });
    started = true;
    if (archive) return await manager.extractDownloadedFile() ? "extracted" : "failed";
    if (!(await manager.extractFilesInDirectory(target))) return "failed";
    await manager.setExtractionComplete(false);
    return "extracted";
  } catch (error) {
    if (started) await manager.failExtraction(error).catch(() => undefined);
    return "failed";
  } finally {
    try {
      const current = started ? await downloadsSublevel.get(gameKey) : undefined;
      if (current?.timestamp === download.timestamp &&
          current.agentPreparationId === download.agentPreparationId && current.extracting) {
        await downloadsSublevel.put(gameKey, { ...current, extracting: false });
      }
    } finally {
      releaseDownloadExtraction(gameKey);
    }
  }
}

export async function verifyGame(task: PrepareGameTask, bind: boolean): Promise<boolean> {
  if (!task.gameKey) return false;
  const key = task.gameKey;
  const game = await gamesSublevel.get(key);
  if (!game || game.isDeleted) return false;
  if (!bind) return isLibraryGamePlayable(key);

  const download = await downloadsSublevel.get(key);
  if (!download || download.agentPreparationId !== task.id || download.timestamp !== task.downloadTimestamp) return false;
  const root = await packagePath(download);
  if (!root) return false;
  const bundle = await findBundle(root);
  if (!bundle) return false;

  const stored = await updateGameRecord(key, {
    executablePath: bundle,
    executablePathUpdatedAt: new Date(),
  });
  return stored?.executablePath === bundle && !stored.isDeleted;
}

export async function playPreparedGame(task: PrepareGameTask): Promise<void> {
  if (!task.gameKey) throw new Error("Missing game");
  await playLibraryGame(task.gameKey);
}
