import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Game } from "@types";
const log = {
  info: (msg: string, ...args: unknown[]) => {
    try {
      console.info(msg, ...args);
    } catch {}
  },
  warn: (msg: string, ...args: unknown[]) => {
    try {
      console.warn(msg, ...args);
    } catch {}
  },
};

const execFileAsync = promisify(execFile);

export interface DetectedGameLocations {
  gameDir: string;
  binaryDir: string;
  hasSteamApi: boolean;
  steamApiDllPath: string | null;
  hasBackup: boolean;
  isCrossOverBottle: boolean;
  bottleName?: string;
}

export function detectGameLocations(game: Game): DetectedGameLocations | null {
  const execPath = game.executablePath;
  if (!execPath) return null;

  const rawDir = path.dirname(execPath);
  if (!fs.existsSync(rawDir)) return null;

  const isCrossOver =
    process.platform === "darwin" &&
    (execPath.includes("/CrossOver/Bottles/") ||
      execPath.includes("/cxbottle/") ||
      (game.winePrefixPath && game.winePrefixPath.includes("/CrossOver/")));

  let bottleName: string | undefined;
  if (isCrossOver) {
    const match = /\/Bottles\/([^/]+)/.exec(
      game.winePrefixPath || execPath
    );
    if (match) bottleName = match[1];
  }

  // Scan for steam_api64.dll or steam_api.dll in candidate directories
  const candidateDirs = [
    rawDir,
    path.join(rawDir, "Binaries", "Win64"),
    path.join(rawDir, "bin"),
    path.join(path.dirname(rawDir), "Binaries", "Win64"),
    path.dirname(rawDir),
  ];

  let targetBinaryDir = rawDir;
  let targetDllPath: string | null = null;

  for (const candidate of candidateDirs) {
    if (fs.existsSync(candidate)) {
      const dll64 = path.join(candidate, "steam_api64.dll");
      const dll32 = path.join(candidate, "steam_api.dll");
      if (fs.existsSync(dll64)) {
        targetBinaryDir = candidate;
        targetDllPath = dll64;
        break;
      }
      if (fs.existsSync(dll32)) {
        targetBinaryDir = candidate;
        targetDllPath = dll32;
        break;
      }
    }
  }

  const backupPath = targetDllPath ? `${targetDllPath}.cerberus_backup` : null;
  const hasBackup = backupPath ? fs.existsSync(backupPath) : false;

  return {
    gameDir: rawDir,
    binaryDir: targetBinaryDir,
    hasSteamApi: targetDllPath !== null,
    steamApiDllPath: targetDllPath,
    hasBackup,
    isCrossOverBottle: Boolean(isCrossOver),
    bottleName,
  };
}

export async function backupOriginalDll(
  dllPath: string | null
): Promise<boolean> {
  if (!dllPath || !fs.existsSync(dllPath)) return false;

  const backupPath = `${dllPath}.cerberus_backup`;
  if (!fs.existsSync(backupPath)) {
    await fs.promises.copyFile(dllPath, backupPath);
    log.info(`[GameFixInstaller] Backup criado para ${dllPath}`);
    return true;
  }
  return false;
}

export async function extractZipArchive(
  zipPath: string,
  destinationDir: string
): Promise<void> {
  if (!fs.existsSync(zipPath)) {
    throw new Error(`Arquivo ZIP não encontrado: ${zipPath}`);
  }

  await fs.promises.mkdir(destinationDir, { recursive: true });

  if (process.platform === "darwin") {
    // macOS: ditto is fast and supports zip format natively
    await execFileAsync("ditto", ["-xk", zipPath, destinationDir]);
  } else if (process.platform === "win32") {
    // Windows: tar or powershell Expand-Archive
    try {
      await execFileAsync("tar", ["-xf", zipPath, "-C", destinationDir]);
    } catch {
      await execFileAsync("powershell", [
        "-NoProfile",
        "-Command",
        `Expand-Archive -Path '${zipPath}' -DestinationPath '${destinationDir}' -Force`,
      ]);
    }
  } else {
    // Linux
    await execFileAsync("unzip", ["-qo", zipPath, "-d", destinationDir]);
  }
}

export async function injectSpacewarConfigs(
  binaryDir: string,
  donorAppId = 480
): Promise<string[]> {
  const injectedFiles: string[] = [];

  // Write steam_appid.txt
  const appIdPath = path.join(binaryDir, "steam_appid.txt");
  await fs.promises.writeFile(appIdPath, `${donorAppId}\n`, "utf8");
  injectedFiles.push("steam_appid.txt");

  // Write OnlineFix.ini template if not already present
  const onlineFixIniPath = path.join(binaryDir, "OnlineFix.ini");
  if (!fs.existsSync(onlineFixIniPath)) {
    const iniContent = [
      "[Main]",
      "RealAppId=480",
      `FakeAppId=${donorAppId}`,
      "Language=brazilian",
      "",
      "[Interfaces]",
      "bSteamNetworking=1",
      "bSteamNetworkingSockets=1",
      "bSteamMatchmaking=1",
      "",
      "[Overlay]",
      "EnableOverlay=1",
      "",
    ].join("\n");
    await fs.promises.writeFile(onlineFixIniPath, iniContent, "utf8");
    injectedFiles.push("OnlineFix.ini");
  }

  return injectedFiles;
}

export async function rollbackFixFiles(
  locations: DetectedGameLocations
): Promise<{ success: boolean; restored: boolean }> {
  let restored = false;

  if (locations.steamApiDllPath) {
    const backupPath = `${locations.steamApiDllPath}.cerberus_backup`;
    if (fs.existsSync(backupPath)) {
      await fs.promises.copyFile(backupPath, locations.steamApiDllPath);
      await fs.promises.unlink(backupPath);
      restored = true;
      log.info(
        `[GameFixInstaller] DLL original restaurada de ${backupPath}`
      );
    }
  }

  // Remove injected files
  const cleanupTargets = [
    path.join(locations.binaryDir, "steam_appid.txt"),
    path.join(locations.binaryDir, "OnlineFix.ini"),
    path.join(locations.binaryDir, "OnlineFix64.dll"),
  ];

  for (const target of cleanupTargets) {
    if (fs.existsSync(target)) {
      try {
        await fs.promises.unlink(target);
      } catch (err) {
        log.warn(`[GameFixInstaller] Falha ao limpar ${target}`, err);
      }
    }
  }

  return { success: true, restored };
}
