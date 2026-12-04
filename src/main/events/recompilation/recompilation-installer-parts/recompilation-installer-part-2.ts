import { shell } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isRecompilationAssetFromRepository, pickRecompilationInstallAsset } from "@shared";
import type { RecompilationActionResult, RecompilationDetails, RecompilationRef, RecompilationReleases } from "@types";
import { HydraApi, logger, SystemPath } from "@main/services";
import { downloadToFile, removeFileQuietly } from "@main/services/download-to-file";
import { forgetRecompilationInstallDirectory, getRecompilationInstallDirectory as getInstallDirectory, INSTALL_MARKER_FILE, type InstallMarker, parseRecompilationRef as parseRef, readInstallMarker, saveRecompilationInstallDirectory } from "../recompilation-paths";
import { getRecompilationExecutableOverride, shouldPrepareAfterUpdate } from "../recompilation-rom";
import { addRecompilationDisc, removeRecompilationDisc } from "../recompilation-disc";
import { apiPath, RecompilationInstallError, sendProgress, hashFile, extractRelease, installsInProgress, getRecompilationInstallState, isPortRunning, resolveTargetDirectory, launchesInProgress } from "./recompilation-installer-part-1";
import { runPreparation } from "./recompilation-installer-part-3";

export const fetchRelease = async (ref: RecompilationRef) => {
  const [details, { releases }] = await Promise.all([
    HydraApi.get<RecompilationDetails>(apiPath(ref), undefined, {
      needsAuth: false,
    }),
    HydraApi.get<RecompilationReleases>(`${apiPath(ref)}/releases`, undefined, {
      needsAuth: false,
    }),
  ]);
  const release =
    releases.find((item) => item.isLatest) ?? releases.at(0) ?? null;
  const asset = release
    ? pickRecompilationInstallAsset(release.assets, process.platform)
    : null;

  if (
    !release ||
    !asset ||
    !isRecompilationAssetFromRepository(
      asset,
      details.repository.fullName,
      release.tag
    )
  ) {
    throw new RecompilationInstallError("no_release_file");
  }

  return { details, release, asset };
};

export const downloadAndInstall = async (
  ref: RecompilationRef,
  installDirectory: string,
  onArchivePath: (archivePath: string) => void
) => {
  const { details, release, asset } = await fetchRelease(ref);
  const archivePath = path.join(
    SystemPath.getPath("temp"),
    `hydra-recompilation-${ref.slug}-${path.basename(asset.name)}`
  );
  onArchivePath(archivePath);

  sendProgress({
    slug: ref.slug,
    phase: "downloading",
    loaded: 0,
    total: asset.size,
  });

  await downloadToFile(asset.url, archivePath, (loaded, total) => {
    sendProgress({
      slug: ref.slug,
      phase: "downloading",
      loaded,
      total: total ?? asset.size,
    });
  });

  const { size } = await fs.promises.stat(archivePath);
  if (size !== asset.size) {
    throw new Error(`Unexpected size for ${asset.name}: ${size}`);
  }
  if (asset.sha256 && (await hashFile(archivePath)) !== asset.sha256) {
    throw new Error(`Checksum mismatch for ${asset.name}`);
  }

  sendProgress({ slug: ref.slug, phase: "extracting" });
  const executablePath = await extractRelease(
    archivePath,
    asset.name,
    installDirectory,
    details.name,
    getRecompilationExecutableOverride(ref.slug)
  );

  const marker: InstallMarker = {
    slug: ref.slug,
    objectId: ref.objectId,
    version: release.version,
    assetName: asset.name,
    executablePath,
    installedAt: new Date().toISOString(),
    name: details.name,
    iconUrl: details.iconUrl,
  };
  await fs.promises.writeFile(
    path.join(installDirectory, INSTALL_MARKER_FILE),
    JSON.stringify(marker, null, 2)
  );
  await saveRecompilationInstallDirectory(ref.slug, installDirectory);
  await addRecompilationDisc(ref, installDirectory, {
    name: details.name,
    iconUrl: details.iconUrl,
  });
};

export const installRecompilation = async (
  rawRef: unknown,
  rawParentDirectory?: unknown
): Promise<RecompilationActionResult> => {
  const ref = parseRef(rawRef);
  if (!ref) return { ok: false, reason: "invalid_port" };
  if (installsInProgress.has(ref.slug)) {
    return { ok: false, reason: "already_installing" };
  }

  installsInProgress.add(ref.slug);

  let archivePath = null as string | null;
  let installDirectory = null as string | null;
  let preparing = false;
  let result: RecompilationActionResult;

  try {
    const current = await getRecompilationInstallState(ref);
    if (await isPortRunning(ref, current?.executablePath ?? null)) {
      return { ok: false, reason: "running" };
    }

    installDirectory = await resolveTargetDirectory(
      ref,
      rawParentDirectory,
      current?.installed === true
    );
    await downloadAndInstall(ref, installDirectory, (downloadPath) => {
      archivePath = downloadPath;
    });
    result = { ok: true };
    preparing = await shouldPrepareAfterUpdate(ref).catch(() => false);
  } catch (error) {
    logger.error(`Failed to install recompilation ${ref.slug}`, error);
    result = {
      ok: false,
      reason:
        error instanceof RecompilationInstallError
          ? error.message
          : "install_failed",
    };
  } finally {
    if (archivePath) await removeFileQuietly(archivePath);
    // Hands the port straight to the preparation, so Play can't start in between.
    if (preparing) launchesInProgress.add(ref.slug);
    installsInProgress.delete(ref.slug);
  }

  sendProgress(
    result.ok
      ? { slug: ref.slug, phase: "done" }
      : { slug: ref.slug, phase: "error", reason: result.reason }
  );

  if (preparing && installDirectory) {
    void runPreparation(ref, installDirectory);
    return { ...result, preparing: true };
  }

  return result;
};

export const uninstallRecompilation = async (
  rawRef: unknown
): Promise<RecompilationActionResult> => {
  const ref = parseRef(rawRef);
  if (!ref) return { ok: false, reason: "invalid_port" };

  const installDirectory = await getInstallDirectory(ref.slug);
  const marker = await readInstallMarker(installDirectory);
  if (marker?.slug !== ref.slug) {
    await removeRecompilationDisc(ref);
    return { ok: false, reason: "not_installed" };
  }

  if (installsInProgress.has(ref.slug)) {
    return { ok: false, reason: "already_installing" };
  }
  if (await isPortRunning(ref, marker.executablePath)) {
    return { ok: false, reason: "running" };
  }

  try {
    await fs.promises.rm(installDirectory, { recursive: true, force: true });
  } catch (error) {
    logger.error(`Failed to uninstall ${ref.slug}`, error);
    return { ok: false, reason: "uninstall_failed" };
  }
  await forgetRecompilationInstallDirectory(ref.slug);
  await removeRecompilationDisc(ref);
  return { ok: true };
};

export const openRecompilationFolder = async (
  rawRef: unknown
): Promise<RecompilationActionResult> => {
  const state = await getRecompilationInstallState(rawRef);
  if (!state?.installPath) return { ok: false, reason: "not_installed" };

  const error = await shell.openPath(state.installPath);
  return error ? { ok: false, reason: error } : { ok: true };
};

export const HYDRA_APPIMAGE_ENV = ["APPDIR", "APPIMAGE", "ARGV0", "OWD"];

export const getPortEnv = (launchEnv: Record<string, string>) => {
  const env = { ...process.env, ...launchEnv };
  for (const key of HYDRA_APPIMAGE_ENV) delete env[key];
  return env;
};

export const spawnPort = (
  executablePath: string,
  launch: { args: string[]; env: Record<string, string> }
) =>
  new Promise<
    | { ok: true; child: ReturnType<typeof spawn> }
    | { ok: false; error: unknown }
  >((resolve) => {
    const child = spawn(executablePath, launch.args, {
      cwd: path.dirname(executablePath),
      env: getPortEnv(launch.env),
      detached: true,
      stdio: "ignore",
      shell: false,
    });
    child.once("spawn", () => {
      child.unref();
      resolve({ ok: true, child });
    });
    child.once("error", (error) => resolve({ ok: false, error }));
  });
