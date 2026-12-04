import fs from "node:fs";
import path from "node:path";

const PRESERVED_LOCAL_ENTRIES = [
  "Saves",
  "saves",
  "SaveData",
  "savedata",
  "steam_settings",
  "OnlineFix.ini",
  "user.cfg",
  "settings.ini",
  "config.ini",
];

export interface SafeSwapResult {
  gameDir: string;
  rollbackPath: string;
  preservedEntries: string[];
  saveBackupDir: string;
}

const copyRecursiveSync = (src: string, dest: string): void => {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursiveSync(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
};

/**
 * Performs a save-safe atomic swap of a game directory:
 * 1. Copies local save/config entries from `gameDir` into `saveBackupDir`.
 * 2. Moves `gameDir` -> `<gameDir>.__cerberus_old_<timestamp>`.
 * 3. Moves `stagingDir` -> `gameDir`.
 * 4. Restores preserved local save/config entries into the new `gameDir`.
 */
export const applySaveSafeSwap = (params: {
  gameDir: string;
  stagingDir: string;
  saveBackupDir: string;
  timestamp?: number;
}): SafeSwapResult => {
  const { gameDir, stagingDir, saveBackupDir } = params;
  const ts = params.timestamp ?? Date.now();

  if (!fs.existsSync(gameDir)) {
    throw new Error(`Game directory does not exist: ${gameDir}`);
  }
  if (!fs.existsSync(stagingDir)) {
    throw new Error(`Staging directory does not exist: ${stagingDir}`);
  }

  fs.mkdirSync(saveBackupDir, { recursive: true });

  const preservedEntries: string[] = [];
  for (const entryName of PRESERVED_LOCAL_ENTRIES) {
    const srcPath = path.join(gameDir, entryName);
    if (fs.existsSync(srcPath)) {
      copyRecursiveSync(srcPath, path.join(saveBackupDir, entryName));
      preservedEntries.push(entryName);
    }
  }

  const rollbackPath = `${gameDir}.__cerberus_old_${ts}`;
  fs.renameSync(gameDir, rollbackPath);

  try {
    fs.renameSync(stagingDir, gameDir);
    for (const entryName of preservedEntries) {
      const backupSrc = path.join(saveBackupDir, entryName);
      const targetDest = path.join(gameDir, entryName);
      copyRecursiveSync(backupSrc, targetDest);
    }
  } catch (err) {
    // Rollback immediately if swap fails
    if (fs.existsSync(gameDir) && !fs.existsSync(stagingDir)) {
      fs.renameSync(gameDir, stagingDir);
    }
    if (fs.existsSync(rollbackPath) && !fs.existsSync(gameDir)) {
      fs.renameSync(rollbackPath, gameDir);
    }
    throw err;
  }

  return {
    gameDir,
    rollbackPath,
    preservedEntries,
    saveBackupDir,
  };
};

export const rollbackSaveSafeSwap = (params: {
  gameDir: string;
  rollbackPath: string;
}): void => {
  const { gameDir, rollbackPath } = params;
  if (!fs.existsSync(rollbackPath)) {
    throw new Error(`Rollback backup not found: ${rollbackPath}`);
  }

  const failedNewPath = `${gameDir}.__cerberus_reverted_${Date.now()}`;
  if (fs.existsSync(gameDir)) {
    fs.renameSync(gameDir, failedNewPath);
  }

  try {
    fs.renameSync(rollbackPath, gameDir);
  } catch (err) {
    if (fs.existsSync(failedNewPath) && !fs.existsSync(gameDir)) {
      fs.renameSync(failedNewPath, gameDir);
    }
    throw err;
  }

  if (fs.existsSync(failedNewPath)) {
    fs.rmSync(failedNewPath, { recursive: true, force: true });
  }
};

export const cleanupSaveSafeRollback = (rollbackPath: string): void => {
  if (rollbackPath && fs.existsSync(rollbackPath)) {
    fs.rmSync(rollbackPath, { recursive: true, force: true });
  }
};
