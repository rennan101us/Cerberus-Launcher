import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { app } from "electron";
import { logsPath } from "@main/constants";
import { logger } from "../logger";
import { UmuUpdater } from "../umu-updater";

export type { UmuProcessHandle } from "../umu-supervised-process";

export type { UmuStatus } from "../umu-launch-monitor";

export const isValidProtonDirectory = (directoryPath: string) => {
  const protonFilePath = path.join(directoryPath, "proton");
  const toolManifestPath = path.join(directoryPath, "toolmanifest.vdf");

  return fs.existsSync(protonFilePath) && fs.existsSync(toolManifestPath);
};

export const getVersionName = (directoryPath: string) => {
  return path.basename(directoryPath);
};

export const getSharedUmuLogPath = () => path.join(logsPath, "umu.log");

export const getUmuLogPath = (gameId?: string | null) =>
  gameId
    ? path.join(logsPath, `umu-${gameId.replaceAll(/[^\w.-]/g, "_")}.log`)
    : getSharedUmuLogPath();

export const appendUmuLogHeader = (umuLogPath: string, header: string) => {
  fs.appendFileSync(umuLogPath, header);
  const sharedLogPath = getSharedUmuLogPath();
  if (umuLogPath !== sharedLogPath) {
    fs.appendFileSync(
      sharedLogPath,
      `${header.trimEnd()}\nOutput: ${path.basename(umuLogPath)}\n`
    );
  }
};

export const getBundledUmuBinaryPath = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, "umu-run")
    : path.join(__dirname, "..", "..", "binaries", "umu", "umu-run");

export const getUmuBinaryPath = () =>
  UmuUpdater.getManagedBinaryPath() ?? getBundledUmuBinaryPath();

export const parsePythonVersion = (versionText: string): [number, number] | null => {
  const match = versionText.trim().match(/^(\d+)\.(\d+)$/);
  if (!match) return null;

  return [Number(match[1]), Number(match[2])];
};

export const hasSupportedPythonVersion = (version: [number, number]) => {
  const [major, minor] = version;
  return major > 3 || (major === 3 && minor >= 10);
};

export const getCompatiblePythonPath = (): string | null => {
  const candidates = [
    process.env.HYDRA_UMU_PYTHON,
    "/usr/bin/python3",
    "python3",
  ]
    .filter((value): value is string => Boolean(value))
    .filter((value, index, arr) => arr.indexOf(value) === index);

  for (const candidate of candidates) {
    try {
      const result = spawnSync(
        candidate,
        [
          "-c",
          "import sys; print(f'{sys.version_info[0]}.{sys.version_info[1]}')",
        ],
        {
          stdio: ["ignore", "pipe", "ignore"],
          encoding: "utf8",
          shell: false,
        }
      );

      if (result.status !== 0) continue;

      const version = parsePythonVersion(result.stdout);
      if (!version || !hasSupportedPythonVersion(version)) continue;

      return candidate;
    } catch {
      continue;
    }
  }

  return null;
};

export const ensureExecutablePermission = (binaryPath: string) => {
  if (process.platform === "win32") return;

  try {
    const currentMode = fs.statSync(binaryPath).mode;
    const hasAnyExecuteBit = (currentMode & 0o111) !== 0;

    if (!hasAnyExecuteBit) {
      fs.chmodSync(binaryPath, 0o755);
    }
  } catch (error) {
    logger.warn("Failed to ensure umu-run executable permission", {
      binaryPath,
      error,
    });
  }
};

export const STEAM_ROOT_SEGMENTS = [
  [".steam", "steam"],
  [".local", "share", "Steam"],
  [".var", "app", "com.valvesoftware.Steam", ".local", "share", "Steam"],
  [".var", "app", "com.valvesoftware.Steam", "data", "Steam"],
  ["snap", "steam", "common", ".local", "share", "Steam"],
];

export const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
