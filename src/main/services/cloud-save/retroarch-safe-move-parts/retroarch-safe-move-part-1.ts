import { createHash } from "node:crypto";
import { constants, createReadStream, promises as fs, type Stats } from "node:fs";
import path from "node:path";

export const hashRetroArchFile = async (filePath: string) => {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) digest.update(chunk);
  return digest.digest("hex");
};

export const copyRetroArchFileVerified = async (
  source: string,
  target: string
) => {
  if (source === target) return;
  const sourceHash = await hashRetroArchFile(source);
  const targetStat = await fs.lstat(target).catch(() => null);
  if (targetStat) {
    if (
      !targetStat.isFile() ||
      targetStat.isSymbolicLink() ||
      (await hashRetroArchFile(target)) !== sourceHash
    ) {
      throw new Error("cloud_save_retroarch_target_occupied");
    }
  } else {
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(source, target, constants.COPYFILE_EXCL);
    if ((await hashRetroArchFile(target)) !== sourceHash) {
      await fs.unlink(target).catch(() => undefined);
      throw new Error("cloud_save_retroarch_copy_failed");
    }
  }
};

export const moveRetroArchFileVerified = async (
  source: string,
  target: string
) => {
  if (source === target) return;
  await copyRetroArchFileVerified(source, target);
  if ((await hashRetroArchFile(source)) !== (await hashRetroArchFile(target))) {
    throw new Error("cloud_save_retroarch_source_changed");
  }
  await fs.unlink(source);
};

export interface RetroArchBatteryFile {
  path: string;
  hash: string;
}

export interface RetroArchBatteryReplacement {
  source: string;
  target: string;
  hash: string;
}

export interface RetroArchBatterySwapOptions {
  replacements: RetroArchBatteryReplacement[];
  archiveFiles: RetroArchBatteryFile[];
  activePathsToClear: string[];
  archiveRoot: string;
  commit: () => Promise<void>;
}

export const batteryFileStat = async (filePath: string) => {
  try {
    const stat = await fs.lstat(filePath);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error("cloud_save_retroarch_target_occupied");
    }
    return stat;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
};

export const assertBatteryDirectorySafe = async (directory: string) => {
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error("cloud_save_retroarch_target_occupied");
  }
};

export const assertBatteryFileUnchanged = async (
  file: RetroArchBatteryFile,
  expectedStat: Stats
) => {
  await assertBatteryDirectorySafe(path.dirname(file.path));
  const current = await batteryFileStat(file.path);
  if (
    !current ||
    current.dev !== expectedStat.dev ||
    current.ino !== expectedStat.ino ||
    (await hashRetroArchFile(file.path)) !== file.hash
  ) {
    throw new Error("cloud_save_retroarch_source_changed");
  }
};
