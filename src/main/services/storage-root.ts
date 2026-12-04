import { app } from "electron";
import fs from "node:fs";
import path from "node:path";

export interface CerberusStorageSubfolders {
  root: string;
  database: string;
  cache: string;
  saves: string;
  stores: string;
  bloodWine: string;
  assets: string;
  downloads: string;
  logs: string;
}

export interface CerberusStorageRootState {
  configured: boolean;
  rootPath: string | null;
  activeUserDataPath: string;
  subfolders: CerberusStorageSubfolders;
}

interface StoragePointerFile {
  version: 1;
  rootPath: string;
  updatedAt: string;
}

const POINTER_FILENAME = "cerberus-storage-root.json";
let resolvedConfiguredRoot: string | null = null;
let initialized = false;

const getPointerFilePath = (): string => {
  try {
    return path.join(app.getPath("appData"), POINTER_FILENAME);
  } catch {
    return path.join(process.cwd(), POINTER_FILENAME);
  }
};

export const normalizeCerberusRootPath = (rawPath: string): string => {
  const trimmed = rawPath.trim();
  const resolved = path.resolve(trimmed);
  const base = path.basename(resolved).toLowerCase();
  if (base === "cerberus") {
    return resolved;
  }
  return path.join(resolved, "Cerberus");
};

export const getCerberusSubfolders = (
  root: string
): CerberusStorageSubfolders => ({
  root,
  database: path.join(root, "Database"),
  cache: path.join(root, "Cache"),
  saves: path.join(root, "Saves"),
  stores: path.join(root, "Stores"),
  bloodWine: path.join(root, "BloodWine"),
  assets: path.join(root, "Assets"),
  downloads: path.join(root, "Downloads"),
  logs: path.join(root, "Logs"),
});

export const ensureCerberusSubfolders = (
  root: string
): CerberusStorageSubfolders => {
  const folders = getCerberusSubfolders(root);
  for (const dir of Object.values(folders)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.mkdirSync(path.join(folders.logs, "Crashpad"), { recursive: true });
  return folders;
};

const readStoredRootPath = (): string | null => {
  try {
    const pointerPath = getPointerFilePath();
    if (!fs.existsSync(pointerPath)) return null;
    const raw = fs.readFileSync(pointerPath, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StoragePointerFile>;
    if (typeof parsed.rootPath === "string" && parsed.rootPath.trim().length > 0) {
      return path.resolve(parsed.rootPath.trim());
    }
  } catch {
    // Ignore malformed pointer file; onboarding will prompt again.
  }
  return null;
};

const writeStoredRootPath = (rootPath: string): void => {
  const pointerPath = getPointerFilePath();
  fs.mkdirSync(path.dirname(pointerPath), { recursive: true });
  const payload: StoragePointerFile = {
    version: 1,
    rootPath,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(pointerPath, JSON.stringify(payload, null, 2), "utf-8");
};

/**
 * Must be called at the very start of the Electron main process (before app.whenReady
 * and before LevelDB or logger initialize) so all Electron/Chromium/Cerberus data
 * is stored inside the user's chosen Cerberus/ directory.
 */
export const initializeCerberusStorageRoot = (): string | null => {
  if (initialized) return resolvedConfiguredRoot;
  initialized = true;

  const stored = readStoredRootPath();
  if (!stored) {
    resolvedConfiguredRoot = null;
    return null;
  }

  try {
    const folders = ensureCerberusSubfolders(stored);
    app.setPath("userData", folders.root);
    app.setPath("sessionData", folders.cache);
    app.setPath("logs", folders.logs);
    app.setPath("crashDumps", path.join(folders.logs, "Crashpad"));
    resolvedConfiguredRoot = folders.root;
    return folders.root;
  } catch {
    resolvedConfiguredRoot = null;
    return null;
  }
};

export const isCerberusStorageRootConfigured = (): boolean =>
  Boolean(resolvedConfiguredRoot);

export const getCerberusStorageRootState = (): CerberusStorageRootState => {
  const activeUserDataPath = app.getPath("userData");
  const base = resolvedConfiguredRoot ?? activeUserDataPath;
  return {
    configured: Boolean(resolvedConfiguredRoot),
    rootPath: resolvedConfiguredRoot,
    activeUserDataPath,
    subfolders: getCerberusSubfolders(base),
  };
};

const copyDirectorySafe = (src: string, dest: string): void => {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    if (
      entry.name === "SingletonLock" ||
      entry.name === "SingletonSocket" ||
      entry.name === "SingletonCookie" ||
      entry.name === "LOCK"
    ) {
      continue;
    }
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    try {
      if (entry.isDirectory()) {
        copyDirectorySafe(srcPath, destPath);
      } else if (entry.isFile()) {
        fs.copyFileSync(srcPath, destPath);
      }
    } catch {
      // Skip locked transient files during live migration
    }
  }
};

export const setCerberusStorageRoot = (
  rawTargetPath: string,
  options?: { migrateExisting?: boolean; relaunch?: boolean }
): {
  rootPath: string;
  subfolders: CerberusStorageSubfolders;
  requiresRestart: boolean;
} => {
  const previousUserData = app.getPath("userData");
  const normalizedRoot = normalizeCerberusRootPath(rawTargetPath);
  const subfolders = ensureCerberusSubfolders(normalizedRoot);

  const isChangingLocation =
    path.resolve(previousUserData) !== path.resolve(normalizedRoot);

  if (options?.migrateExisting && isChangingLocation) {
    // Migrate database & user assets into the structured Cerberus subfolders
    const oldDb = path.join(previousUserData, "hydra-db");
    if (fs.existsSync(oldDb)) {
      copyDirectorySafe(oldDb, path.join(subfolders.database, "hydra-db"));
    }
    const oldStores = path.join(previousUserData, "stores");
    if (fs.existsSync(oldStores)) {
      copyDirectorySafe(oldStores, subfolders.stores);
    }
    const oldBackups = path.join(previousUserData, "Backups");
    if (fs.existsSync(oldBackups)) {
      copyDirectorySafe(oldBackups, path.join(subfolders.saves, "Backups"));
    }
    const oldAssets = path.join(previousUserData, "Assets");
    if (fs.existsSync(oldAssets)) {
      copyDirectorySafe(oldAssets, subfolders.assets);
    }
  }

  writeStoredRootPath(normalizedRoot);
  resolvedConfiguredRoot = normalizedRoot;

  if (options?.relaunch && isChangingLocation) {
    app.relaunch();
    app.exit(0);
  }

  return {
    rootPath: normalizedRoot,
    subfolders,
    requiresRestart: isChangingLocation,
  };
};
