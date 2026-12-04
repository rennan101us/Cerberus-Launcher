import fs from "node:fs";
import path from "node:path";
import type { RetroArchCore, RetroArchCoreInstallProgress, RetroArchCoreInstallResult, RetroArchCoreName, RetroArchInstallProgress } from "@types";
import { logger } from "../../logger";
import { SevenZip } from "../../7zip";
import { SystemPath } from "../../system-path";
import { WindowManager } from "../../window-manager";
import { downloadToFile, removeFileQuietly } from "../../download-to-file";
import { swapCoreLibrary } from "../swap-core-library";
import { removeDirectoryQuietly } from "../swap-directory";
import { RETROARCH_CORE_NAMES, isRetroArchCoreName } from "../retroarch-cores";
import { buildCoreDownloadUrl, coreLibraryFileName } from "../retroarch-install-sources";
import { getRetroArchConfig, updateRetroArchConfig } from "../retroarch-repository";

export const managedRetroArchDir = (): string =>
  path.join(SystemPath.getPath("userData"), "retroarch");

export const managedCoresDir = (): string =>
  path.join(managedRetroArchDir(), "cores");

export const resolveCoresDir = (coresDir: string | null): string =>
  coresDir ?? managedCoresDir();

export const detectInstalledCores = (
  coresDir: string
): Partial<Record<RetroArchCoreName, string>> => {
  const found: Partial<Record<RetroArchCoreName, string>> = {};
  for (const core of RETROARCH_CORE_NAMES) {
    const libraryPath = path.join(coresDir, coreLibraryFileName(core));
    if (fs.existsSync(libraryPath)) {
      found[core] = libraryPath;
    }
  }
  return found;
};

export const buildCoresStateForDir = (
  coresDir: string | null,
  currentCores: Record<RetroArchCoreName, RetroArchCore>
): Record<RetroArchCoreName, RetroArchCore> => {
  const detected = detectInstalledCores(resolveCoresDir(coresDir));
  const cores = { ...currentCores };
  for (const core of RETROARCH_CORE_NAMES) {
    const libraryPath = detected[core] ?? null;
    const previous = currentCores[core];
    if (libraryPath && previous?.path === libraryPath) {
      cores[core] = previous;
    } else {
      cores[core] = {
        name: core,
        installed: libraryPath !== null,
        version: null,
        path: libraryPath,
        installedAt: libraryPath ? Date.now() : null,
      };
    }
  }
  return cores;
};

export const sendCoreProgress = (progress: RetroArchCoreInstallProgress): void => {
  WindowManager.mainWindow?.webContents.send(
    "on-retroarch-core-install-progress",
    progress
  );
};

export const sendInstallProgress = (progress: RetroArchInstallProgress): void => {
  WindowManager.mainWindow?.webContents.send(
    "on-retroarch-install-progress",
    progress
  );
};

export const downloadAndInstallCore = async (
  core: RetroArchCoreName
): Promise<RetroArchCoreInstallResult> => {
  if (!isRetroArchCoreName(core)) {
    logger.error("Refused to install unknown RetroArch core", { core });
    return { ok: false, core, reason: "invalid_core" };
  }

  const downloadUrl = buildCoreDownloadUrl(core);
  if (!downloadUrl) {
    logger.error("No core download available for this platform", {
      core,
      platform: process.platform,
      arch: process.arch,
    });
    sendCoreProgress({ core, phase: "error", reason: "unsupported_platform" });
    return { ok: false, core, reason: "unsupported_platform" };
  }

  const libraryFileName = coreLibraryFileName(core);
  const archivePath = path.join(
    SystemPath.getPath("temp"),
    `${libraryFileName}.zip`
  );
  const currentConfig = await getRetroArchConfig();
  const coresDir = resolveCoresDir(currentConfig.coresDir);
  const libraryPath = path.join(coresDir, libraryFileName);

  const stagingDir = path.join(
    SystemPath.getPath("temp"),
    `retroarch-core-${core}-staging`
  );

  const removeArchive = async () => {
    await removeFileQuietly(archivePath);
  };

  try {
    sendCoreProgress({ core, phase: "downloading", loaded: 0 });
    const { lastModified } = await downloadToFile(
      downloadUrl,
      archivePath,
      (loaded, total) => {
        sendCoreProgress({
          core,
          phase: "downloading",
          loaded,
          total: total ?? undefined,
        });
      }
    );

    sendCoreProgress({ core, phase: "extracting" });
    await removeDirectoryQuietly(stagingDir);
    await fs.promises.mkdir(stagingDir, { recursive: true });
    await SevenZip.extractFile({
      filePath: archivePath,
      outputPath: stagingDir,
    });
    await removeArchive();

    const stagedLibrary = path.join(stagingDir, libraryFileName);
    if (!fs.existsSync(stagedLibrary)) {
      logger.error("Core archive extracted but library file is missing", {
        core,
        downloadUrl,
        stagedLibrary,
      });
      await removeDirectoryQuietly(stagingDir);
      sendCoreProgress({ core, phase: "error", reason: "extract_failed" });
      return { ok: false, core, reason: "extract_failed" };
    }

    await swapCoreLibrary(stagedLibrary, libraryPath, async () => {
      await updateRetroArchConfig((current) => ({
        ...current,
        cores: {
          ...current.cores,
          [core]: {
            name: core,
            installed: true,
            version: lastModified,
            path: libraryPath,
            installedAt: Date.now(),
          },
        },
      }));
    });

    await removeDirectoryQuietly(stagingDir);

    sendCoreProgress({ core, phase: "done", path: libraryPath });
    return { ok: true, core, path: libraryPath };
  } catch (error) {
    logger.error("Failed to install RetroArch core", {
      core,
      downloadUrl,
      coresDir,
      error,
    });
    await removeArchive();
    await removeDirectoryQuietly(stagingDir);
    sendCoreProgress({ core, phase: "error", reason: "install_failed" });
    return { ok: false, core, reason: "install_failed" };
  }
};

export const downloadAndInstallAllCores = async (): Promise<
  RetroArchCoreInstallResult[]
> => {
  const results: RetroArchCoreInstallResult[] = [];
  for (const core of RETROARCH_CORE_NAMES) {
    results.push(await downloadAndInstallCore(core));
  }
  return results;
};

export const findExecutableInDir = (
  root: string,
  matcher: (name: string) => boolean
): string | null => {
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (matcher(entry.name.toLowerCase())) {
        return full;
      }
    }
  }
  return null;
};
