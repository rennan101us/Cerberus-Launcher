import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const reservedBottles = new Set<string>();

export const hasMultipleInstallerBottlesReserved = () =>
  reservedBottles.size > 1;

const canonicalBottlePath = (bottleDir: string) => {
  const resolved = path.resolve(bottleDir);
  try {
    return fs.realpathSync.native(resolved);
  } catch {
    const parent = path.dirname(resolved);
    return parent === resolved
      ? resolved
      : path.join(canonicalBottlePath(parent), path.basename(resolved));
  }
};

export class InstallerBottleBusyError extends Error {
  constructor(bottleDir: string) {
    super(
      `A garrafa Red Wine '${path.basename(bottleDir)}' está em uso por outro instalador.`
    );
    this.name = "InstallerBottleBusyError";
  }
}

export function reserveInstallerBottle(bottleDir: string) {
  const key = canonicalBottlePath(bottleDir);
  if (reservedBottles.has(key)) throw new InstallerBottleBusyError(bottleDir);
  reservedBottles.add(key);
  return () => reservedBottles.delete(key);
}

export function waitForInstallerSpawn(
  child: ChildProcess,
  onClose: (code: number | null) => void,
  onError: (error: Error) => void
) {
  return new Promise<void>((resolve, reject) => {
    let spawned = false;
    child.once("spawn", () => {
      spawned = true;
      resolve();
    });
    child.on("error", (error) => {
      if (spawned) {
        onError(error);
      } else {
        reject(error);
      }
    });
    child.once("close", (code) => {
      if (spawned) {
        onClose(code);
      } else {
        reject(new Error("Red Wine installer closed before starting"));
      }
    });
  });
}
