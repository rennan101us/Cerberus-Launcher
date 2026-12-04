import fs from "node:fs";
import path from "node:path";
import { Ps4PkgError, readPs4PkgInfo, type Ps4PkgInfo } from "../ps4-pkg-info";
import { hasPs4Title, runWorkers, assertPs4UpdateFits, installUpdate } from "./ps4-pkg-install-part-1";
import type { Ps4PkgInstallOptions, Ps4PkgInstallResult } from "./ps4-pkg-install-part-1";

export const installGame = async (
  pkgPath: string,
  info: Ps4PkgInfo,
  target: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal
) => {
  if (await hasPs4Title(target, info.titleId)) return;
  if (fs.existsSync(target)) {
    throw new Ps4PkgError(
      "failed",
      `${target} already exists and is not ${info.titleId}`
    );
  }

  const staging = path.join(
    path.dirname(target),
    `.${path.basename(target)}.hydra-install`
  );
  await fs.promises.rm(staging, { recursive: true, force: true });
  try {
    await runWorkers(pkgPath, staging, onProgress, signal);
    await fs.promises.rename(staging, target);
  } finally {
    await fs.promises.rm(staging, { recursive: true, force: true });
  }
};

export let installQueue: Promise<unknown> = Promise.resolve();

export const runInQueue = <T>(task: () => Promise<T>): Promise<T> => {
  const result = installQueue.then(task, task);
  installQueue = result.catch(() => undefined);
  return result;
};

export const installPs4Pkg = (
  options: Ps4PkgInstallOptions
): Promise<Ps4PkgInstallResult> => runInQueue(() => installNow(options));

export const installNow = async ({
  pkgPath,
  gameDirectory,
  onProgress,
  signal,
  deletePkg = false,
}: Ps4PkgInstallOptions): Promise<Ps4PkgInstallResult> => {
  const info = await readPs4PkgInfo(pkgPath);
  if (info.isDeltaPatch) {
    throw new Ps4PkgError("unsupported_pkg", "Delta updates are not supported");
  }

  const besidePkg = path.join(path.dirname(pkgPath), info.titleId);
  let target: string;

  if (info.kind === "game") {
    target = besidePkg;
    await installGame(pkgPath, info, target, onProgress, signal);
  } else if (info.kind === "patch") {
    target = gameDirectory ?? besidePkg;
    await assertPs4UpdateFits(info, target);
    await installUpdate(pkgPath, target, onProgress, signal);
  } else {
    throw new Ps4PkgError(
      "unsupported_pkg",
      `PKG of kind ${info.kind} is not supported`
    );
  }

  if (deletePkg) await fs.promises.rm(pkgPath, { force: true });
  return { info, gameDirectory: target };
};
