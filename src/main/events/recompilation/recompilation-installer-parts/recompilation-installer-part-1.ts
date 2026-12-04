import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { RecompilationInstallProgress, RecompilationInstallState, RecompilationPrepareProgress, RecompilationRef } from "@types";
import { logger, SevenZip, WindowManager } from "@main/services";
import { getRecompilationInstallDirectory as getInstallDirectory, INSTALL_MARKER_FILE, parseRecompilationRef as parseRef, readInstallMarker } from "../recompilation-paths";
import { getRecompilationExecutableOverride } from "../recompilation-rom";
import recompilationSaves from "../recompilation-saves.json";
import { findDeclaredRecompilationEntry, findRecompilationExecutable, isBareReleaseExecutable, isNestedReleaseArchive, restoreExecutableBits } from "../recompilation-executable";
import { getPortEnv } from "./recompilation-installer-part-2";

export const MAX_NESTED_ARCHIVES = 3;

export class RecompilationInstallError extends Error {}

export const installsInProgress = new Set<string>();

export const launchesInProgress = new Set<string>();

export const preparesInProgress = new Set<string>();

export const sendProgress = (progress: RecompilationInstallProgress) => {
  WindowManager.mainWindow?.webContents.send(
    "on-recompilation-install-progress",
    progress
  );
};

export const sendPrepareProgress = (progress: RecompilationPrepareProgress) => {
  if (progress.phase === "running") preparesInProgress.add(progress.slug);
  else preparesInProgress.delete(progress.slug);

  WindowManager.mainWindow?.webContents.send(
    "on-recompilation-prepare-progress",
    progress
  );
};

export const apiPath = ({ objectId, slug }: RecompilationRef) =>
  `/games/launchbox/${objectId}/recompilations/${slug}`;

export const loadSession = () => import("../recompilation-session");

export const hashFile = (filePath: string) =>
  new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(filePath)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });

export const isExecutableInUse = async (executablePath: string | null) => {
  if (!executablePath) return false;
  try {
    const handle = await fs.promises.open(executablePath, "r+");
    await handle.close();
    return false;
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return code === "EBUSY" || code === "ETXTBSY";
  }
};

export const isPortRunning = async (
  ref: RecompilationRef,
  executablePath: string | null
) => {
  if (launchesInProgress.has(ref.slug)) return true;
  const { isRecompilationRunning } = await loadSession();
  return isRecompilationRunning(ref) || isExecutableInUse(executablePath);
};

export const getSingleEntry = async (directory: string) => {
  const entries = await fs.promises.readdir(directory, {
    withFileTypes: true,
  });
  return entries.length === 1 ? entries[0] : null;
};

export const refreshDeclaredEntry = async (
  slug: string,
  installDirectory: string,
  executablePath: string
) => {
  const declared = await findDeclaredRecompilationEntry(
    installDirectory,
    getRecompilationExecutableOverride(slug)
  ).catch(() => null);
  if (!declared || declared === executablePath) return executablePath;

  const marker = await readInstallMarker(installDirectory);
  if (marker) {
    await fs.promises.writeFile(
      path.join(installDirectory, INSTALL_MARKER_FILE),
      JSON.stringify({ ...marker, executablePath: declared }, null, 2)
    );
  }
  return declared;
};

export const extractNestedArchives = async (stagingDirectory: string) => {
  for (let layer = 0; layer < MAX_NESTED_ARCHIVES; layer++) {
    const entry = await getSingleEntry(stagingDirectory);
    if (!entry?.isFile() || !isNestedReleaseArchive(entry.name)) return;

    const archivePath = path.join(stagingDirectory, entry.name);
    await SevenZip.extractFile({
      filePath: archivePath,
      outputPath: stagingDirectory,
    });
    await fs.promises.rm(archivePath, { force: true });
  }
};

export const resolveExtractedRoot = async (stagingDirectory: string) => {
  const entry = await getSingleEntry(stagingDirectory);
  return entry?.isDirectory()
    ? path.join(stagingDirectory, entry.name)
    : stagingDirectory;
};

export const APPIMAGE_EXTRACT_TIMEOUT_MS = 10 * 60 * 1000;

export const extractAppImageWithItself = (
  appImagePath: string,
  stagingDirectory: string
) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(appImagePath, ["--appimage-extract"], {
      cwd: stagingDirectory,
      env: getPortEnv({}),
      stdio: "ignore",
      shell: false,
    });
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("--appimage-extract timed out"));
    }, APPIMAGE_EXTRACT_TIMEOUT_MS);
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new Error(`--appimage-extract exited with ${code}`));
    });
  });

export const extractReleaseArchive = async (
  archivePath: string,
  assetName: string,
  stagingDirectory: string
) => {
  try {
    await SevenZip.extractFile({
      filePath: archivePath,
      outputPath: stagingDirectory,
    });
  } catch (error) {
    const isAppImage = assetName.toLowerCase().endsWith(".appimage");
    if (process.platform !== "linux" || !isAppImage) throw error;

    logger.warn(`7-Zip could not open ${assetName}, using its own extractor`);
    await fs.promises.rm(stagingDirectory, { recursive: true, force: true });
    await fs.promises.mkdir(stagingDirectory, { recursive: true });
    // Only this user runs the downloaded AppImage, once, to unpack it.
    await fs.promises.chmod(archivePath, 0o700);
    await extractAppImageWithItself(archivePath, stagingDirectory);
  }
};

export const extractRelease = async (
  archivePath: string,
  assetName: string,
  installDirectory: string,
  portName: string,
  executableOverride: string | null
) => {
  const stagingDirectory = `${installDirectory}.partial`;
  await fs.promises.rm(stagingDirectory, { recursive: true, force: true });

  try {
    if (isBareReleaseExecutable(assetName, executableOverride)) {
      await fs.promises.mkdir(stagingDirectory, { recursive: true });
      await fs.promises.copyFile(
        archivePath,
        path.join(stagingDirectory, path.basename(assetName))
      );
    } else {
      await extractReleaseArchive(archivePath, assetName, stagingDirectory);
    }
    await extractNestedArchives(stagingDirectory);
    const root = await resolveExtractedRoot(stagingDirectory);
    await restoreExecutableBits(root);
    const executablePath = await findRecompilationExecutable(
      root,
      portName,
      executableOverride
    );
    if (!executablePath) throw new RecompilationInstallError("no_executable");
    await fs.promises.mkdir(installDirectory, { recursive: true });
    await fs.promises.cp(root, installDirectory, {
      recursive: true,
      force: true,
      verbatimSymlinks: true,
    });
    return path.join(installDirectory, path.relative(root, executablePath));
  } finally {
    await fs.promises.rm(stagingDirectory, { recursive: true, force: true });
  }
};

export const getRecompilationInstallState = async (
  rawRef: unknown
): Promise<RecompilationInstallState | null> => {
  const ref = parseRef(rawRef);
  if (!ref) return null;

  const installDirectory = await getInstallDirectory(ref.slug);
  const marker = await readInstallMarker(installDirectory);
  const installed = marker?.slug === ref.slug;

  return {
    installed,
    isInstalling: installsInProgress.has(ref.slug),
    isPreparing: preparesInProgress.has(ref.slug),
    version: installed ? marker.version : null,
    installPath: installed ? installDirectory : null,
    installParentPath: path.dirname(installDirectory),
    executablePath: installed ? marker.executablePath : null,
    hasCloudSaves: Object.hasOwn(recompilationSaves, ref.slug),
  };
};

export const resolveTargetDirectory = async (
  ref: RecompilationRef,
  rawParentDirectory: unknown,
  isInstalled: boolean
) => {
  if (
    isInstalled ||
    typeof rawParentDirectory !== "string" ||
    !path.isAbsolute(rawParentDirectory)
  ) {
    return getInstallDirectory(ref.slug);
  }

  try {
    await fs.promises.mkdir(rawParentDirectory, { recursive: true });
    await fs.promises.access(rawParentDirectory, fs.constants.W_OK);
  } catch {
    throw new RecompilationInstallError("install_folder_unwritable");
  }
  return path.join(rawParentDirectory, ref.slug);
};
