import { realpathSync } from "node:fs";
import path from "node:path";
import type { Shadps4ProcessIdentity } from "./shadps4-files-part-1";

export const resolveExecutableIdentity = (executablePath: string): string => {
  let resolvedPath = executablePath;
  try {
    resolvedPath = realpathSync(executablePath);
  } catch {
    resolvedPath = executablePath;
  }

  return process.platform === "win32"
    ? path.win32.normalize(resolvedPath).toLowerCase()
    : resolvedPath;
};

export const isCoreExecutable = (
  { exe, environ }: Shadps4ProcessIdentity,
  corePath: string | null
): boolean => {
  if (corePath === null) return true;

  const target = resolveExecutableIdentity(corePath);
  return [exe, environ?.APPIMAGE].some(
    (candidate) =>
      Boolean(candidate) &&
      resolveExecutableIdentity(candidate as string) === target
  );
};

export const findShadps4CorePid = (
  processes: ReadonlyArray<Shadps4ProcessIdentity>,
  parentPid: number,
  knownPids: ReadonlySet<number>,
  corePath: string | null
): number | null =>
  processes.find(
    (candidate) =>
      !knownPids.has(candidate.pid) &&
      !candidate.name.toLowerCase().includes("qtlauncher") &&
      isCoreExecutable(candidate, corePath) &&
      (process.platform !== "win32" || candidate.parentPid === parentPid)
  )?.pid ?? null;
