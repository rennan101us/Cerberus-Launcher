import fs from "node:fs";
import path from "node:path";

export const SAFE_MODE_LOCK_FILE = ".cerberus-installer-safe.json";
export const SAFE_MODE_BACKUP_FILE = "cxbottle.conf.inst_bak";

export interface InstallerSafeLock {
  pid: number;
  startedAt: number;
}

export interface BottleGamingSyncOptions {
  backend?: "d3dmetal" | "dxmt" | "dxvk" | "wined3d";
  syncMode?: "msync" | "esync" | "none";
  metalFx?: boolean;
  rosettaAvx?: boolean;
}

const INSTALLER_ONLY_KEYS = [
  "OMP_NUM_THREADS",
  "NUMBER_OF_PROCESSORS",
  "WINE_CPU_TOPOLOGY",
  "WINE_LARGE_ADDRESS_AWARE",
  "WINEDLLOVERRIDES",
];

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: unknown) {
    return (err as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

export function readInstallerSafeLock(
  bottleDir: string
): InstallerSafeLock | null {
  const lockPath = path.join(bottleDir, SAFE_MODE_LOCK_FILE);
  if (!fs.existsSync(lockPath)) return null;
  try {
    const parsed = JSON.parse(
      fs.readFileSync(lockPath, "utf-8")
    ) as Partial<InstallerSafeLock>;
    if (
      typeof parsed.pid === "number" &&
      typeof parsed.startedAt === "number"
    ) {
      return { pid: parsed.pid, startedAt: parsed.startedAt };
    }
    return null;
  } catch {
    return null;
  }
}

export function isInstallerSafeModeActive(bottleDir: string): boolean {
  const lock = readInstallerSafeLock(bottleDir);
  if (!lock) return false;
  return isPidAlive(lock.pid);
}

export async function updateInstallerSafeLockPid(
  bottleDir: string,
  pid: number
): Promise<void> {
  if (!Number.isInteger(pid) || pid <= 0) return;
  const lockPath = path.join(bottleDir, SAFE_MODE_LOCK_FILE);
  try {
    const payload: InstallerSafeLock = { pid, startedAt: Date.now() };
    await fs.promises.writeFile(lockPath, JSON.stringify(payload), "utf-8");
  } catch {
    // ignore lock write failures
  }
}

export function hasOrphanedSafeModeArtifacts(confContent: string): boolean {
  const hasIsdoneOverride =
    /^"?WINEDLLOVERRIDES"?\s*=\s*"?[^"\r\n]*isdone=n,b/m.test(confContent);
  const hasCpuTopologyCap = /^"?WINE_CPU_TOPOLOGY"?\s*=\s*"?2:0,1"?/m.test(
    confContent
  );
  const hasCpuCountCap = /^"?NUMBER_OF_PROCESSORS"?\s*=\s*"?2"?/m.test(
    confContent
  );
  return hasIsdoneOverride || (hasCpuTopologyCap && hasCpuCountCap);
}

function upsertEnvVars(content: string, vars: Record<string, string>): string {
  let updated = content;
  if (!updated.includes("[EnvironmentVariables]")) {
    updated += "\n[EnvironmentVariables]\n";
  }
  for (const [k, v] of Object.entries(vars)) {
    const regex = new RegExp(`^"?${k}"?\\s*=.*$`, "m");
    const entry = `"${k}" = "${v}"`;
    if (regex.test(updated)) {
      updated = updated.replace(regex, entry);
    } else {
      updated = updated.replace(
        "[EnvironmentVariables]",
        `[EnvironmentVariables]\n${entry}`
      );
    }
  }
  return updated;
}

/**
 * Temporarily switches bottle's `cxbottle.conf` to safe installer mode
 * (disabling MSync/D3DMetal/AVX and capping CPUs) so that CrossOver's internal
 * `CXBottle::set_environment` does NOT override our Safe Mode variables.
 * Never overwrites an existing `.inst_bak` so repeated/crashed installs keep the clean backup.
 */
export async function applyInstallerSafeBottleConfig(
  bottleDir: string,
  installerPid: number = process.pid
): Promise<string | null> {
  const confPath = path.join(bottleDir, "cxbottle.conf");
  if (!fs.existsSync(confPath)) return null;

  try {
    const backupPath = path.join(bottleDir, SAFE_MODE_BACKUP_FILE);
    let originalContent: string;
    if (fs.existsSync(backupPath)) {
      originalContent = await fs.promises.readFile(backupPath, "utf-8");
    } else {
      originalContent = await fs.promises.readFile(confPath, "utf-8");
      await fs.promises.writeFile(backupPath, originalContent, "utf-8");
    }

    await updateInstallerSafeLockPid(bottleDir, installerPid);

    const safeVars: Record<string, string> = {
      RETINA_MODE: "0",
      MTL_HUD_ENABLED: "0",
      WINEESYNC: "0",
      DXVK: "0",
      WINED3DMETAL: "0",
      CX_GRAPHICS_BACKEND: "wined3d",
      WINEMSYNC: "0",
      D3DM_ENABLE_METALFX: "0",
      D3DM_SUPPORT_DXR: "0",
      ROSETTA_ADVERTISE_AVX: "0",
      ROSETTA_ENABLE_AVX: "0",
      DXMT_ENABLE_NVEXT: "0",
      D3DM_MTL4: "0",
      WINEDLLOVERRIDES: "isdone=n,b;unarc=n,b",
      WINE_LARGE_ADDRESS_AWARE: "0",
      WINE_CPU_TOPOLOGY: "2:0,1",
      NUMBER_OF_PROCESSORS: "2",
      OMP_NUM_THREADS: "2",
    };

    const currentContent = await fs.promises.readFile(confPath, "utf-8");
    const updated = upsertEnvVars(currentContent, safeVars);
    await fs.promises.writeFile(confPath, updated, "utf-8");
    return originalContent;
  } catch {
    return null;
  }
}

/** Restores bottle's `cxbottle.conf` back to optimal gaming settings after installer exits. */
export async function restoreBottleOptimalConfig(
  bottleDir: string,
  backupContent?: string | null
): Promise<void> {
  const confPath = path.join(bottleDir, "cxbottle.conf");
  const backupPath = path.join(bottleDir, SAFE_MODE_BACKUP_FILE);
  const lockPath = path.join(bottleDir, SAFE_MODE_LOCK_FILE);

  if (backupContent != null) {
    await fs.promises.writeFile(confPath, backupContent, "utf-8");
  } else if (fs.existsSync(backupPath)) {
    const content = await fs.promises.readFile(backupPath, "utf-8");
    await fs.promises.writeFile(confPath, content, "utf-8");
  }
  if (fs.existsSync(backupPath)) {
    await fs.promises.unlink(backupPath);
  }
  if (fs.existsSync(lockPath)) {
    await fs.promises.unlink(lockPath);
  }
}

/**
 * Strips installer-only caps and synchronizes CrossOver 26+ gaming variables
 * (`CX_GRAPHICS_BACKEND`, `D3DM_MTL4`, `D3DM_ENABLE_METALFX`, sync mode, AVX)
 * into `cxbottle.conf` when no installer is actively running.
 */
export async function syncBottleGamingConfig(
  bottleDir: string,
  options: BottleGamingSyncOptions = {}
): Promise<boolean> {
  const confPath = path.join(bottleDir, "cxbottle.conf");
  if (!fs.existsSync(confPath) || isInstallerSafeModeActive(bottleDir)) {
    return false;
  }

  let content = await fs.promises.readFile(confPath, "utf-8");
  for (const key of INSTALLER_ONLY_KEYS) {
    content = content.replace(
      new RegExp(`^"?${key}"?\\s*=.*\\r?\\n?`, "gm"),
      ""
    );
  }

  const backend = options.backend ?? "d3dmetal";
  const syncMode = options.syncMode ?? "msync";
  const vars: Record<string, string> = {
    CX_GRAPHICS_BACKEND: backend,
    WINED3DMETAL: backend === "d3dmetal" ? "1" : "0",
    DXVK: backend === "dxvk" ? "1" : "0",
    D3DM_MTL4: backend === "d3dmetal" ? "1" : "0",
    D3DM_ENABLE_METALFX:
      backend === "d3dmetal" && options.metalFx !== false ? "1" : "0",
    WINEMSYNC: syncMode === "msync" ? "1" : "0",
    WINEESYNC: syncMode === "esync" ? "1" : "0",
    ROSETTA_ADVERTISE_AVX: options.rosettaAvx === false ? "0" : "1",
    ROSETTA_ENABLE_AVX: options.rosettaAvx === false ? "0" : "1",
  };

  content = upsertEnvVars(content, vars);
  await fs.promises.writeFile(confPath, content, "utf-8");
  return true;
}

export async function ensureBottleReadyForGaming(
  bottleDir: string,
  options?: BottleGamingSyncOptions
): Promise<{
  status:
    | "installer-active"
    | "restored-backup"
    | "sanitized-orphan"
    | "synced"
    | "skipped";
}> {
  const confPath = path.join(bottleDir, "cxbottle.conf");
  if (!fs.existsSync(confPath)) return { status: "skipped" };

  if (isInstallerSafeModeActive(bottleDir)) {
    return { status: "installer-active" };
  }

  const backupPath = path.join(bottleDir, SAFE_MODE_BACKUP_FILE);
  const lockPath = path.join(bottleDir, SAFE_MODE_LOCK_FILE);

  if (fs.existsSync(backupPath)) {
    await restoreBottleOptimalConfig(bottleDir);
    if (options) {
      await syncBottleGamingConfig(bottleDir, options);
    }
    return { status: "restored-backup" };
  }

  if (fs.existsSync(lockPath)) {
    try {
      await fs.promises.unlink(lockPath);
    } catch {
      // ignore
    }
  }

  const content = await fs.promises.readFile(confPath, "utf-8");
  if (hasOrphanedSafeModeArtifacts(content)) {
    await syncBottleGamingConfig(
      bottleDir,
      options ?? { backend: "d3dmetal", syncMode: "msync" }
    );
    return { status: "sanitized-orphan" };
  }

  if (options) {
    await syncBottleGamingConfig(bottleDir, options);
    return { status: "synced" };
  }

  return { status: "skipped" };
}

export async function recoverOrphanedInstallerBottles(
  bottlesDir: string
): Promise<string[]> {
  if (!bottlesDir || !fs.existsSync(bottlesDir)) return [];
  const recovered: string[] = [];

  try {
    const entries = await fs.promises.readdir(bottlesDir, {
      withFileTypes: true,
    });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const bottleDir = path.join(bottlesDir, entry.name);
      const confPath = path.join(bottleDir, "cxbottle.conf");
      if (!fs.existsSync(confPath) || isInstallerSafeModeActive(bottleDir)) {
        continue;
      }

      const hasLock = fs.existsSync(path.join(bottleDir, SAFE_MODE_LOCK_FILE));
      const hasBackup = fs.existsSync(
        path.join(bottleDir, SAFE_MODE_BACKUP_FILE)
      );
      let hasArtifacts = false;
      if (!hasLock && !hasBackup) {
        try {
          const content = await fs.promises.readFile(confPath, "utf-8");
          hasArtifacts = hasOrphanedSafeModeArtifacts(content);
        } catch {
          // ignore
        }
      }

      if (hasLock || hasBackup || hasArtifacts) {
        const res = await ensureBottleReadyForGaming(bottleDir);
        if (
          res.status === "restored-backup" ||
          res.status === "sanitized-orphan"
        ) {
          recovered.push(entry.name);
        }
      }
    }
  } catch {
    // ignore scan errors
  }

  return recovered;
}
