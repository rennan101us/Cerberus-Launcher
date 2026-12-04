import { shell } from "electron";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { EmulatorBinary, EmulatorInstallProgress, EmulatorSystem, ResolvedInstallOption } from "@types";
import { getDownloadsPath } from "@main/events/helpers/get-downloads-path";
import { logger } from "../../logger";
import { SevenZip } from "../../7zip";
import { SystemPath } from "../../system-path";
import { WindowManager } from "../../window-manager";
import { downloadToFile, removeFileQuietly } from "../../download-to-file";
import { resolveInstallOptions, resolveShadps4CoreOption } from "../emulator-install-sources";
import { findManagedEmulatorExecutable, requireManagedEmulatorExecutable, type ManagedExecutableBinary } from "../find-managed-emulator-executable";
import { KNOWN_BINARIES } from "../known-binaries";
import { SHADPS4_CORE_BINARY, SHADPS4_CORE_DIRECTORY, writeShadps4VersionRecord } from "../shadps4-files";
import { assertValidEmulatorExecutable } from "../validate-emulator-executable";

export const execFileAsync = promisify(execFile);

export const resolveEmulatorInstallOptions = (
  binary: EmulatorBinary
): Promise<ResolvedInstallOption[]> =>
  resolveInstallOptions(binary, process.platform, process.arch);

export const sendProgress = (progress: EmulatorInstallProgress): void => {
  WindowManager.mainWindow?.webContents.send(
    "on-emulator-install-progress",
    progress
  );
};

export const runWindowsInstaller = async (filePath: string): Promise<boolean> => {
  const launched = await new Promise<boolean>((resolve) => {
    const child = spawn(filePath, [], {
      detached: true,
      stdio: "ignore",
      shell: false,
    });
    child.once("spawn", () => {
      child.unref();
      resolve(true);
    });
    child.once("error", (error) => {
      logger.error("Failed to launch emulator installer", error);
      resolve(false);
    });
  });

  if (launched) return true;

  const openError = await shell.openPath(filePath);
  return openError.length === 0;
};

export const BINARY_TO_SYSTEM: Record<EmulatorBinary, EmulatorSystem> = {
  duckstation: "ps1",
  pcsx2: "ps2",
  rpcs3: "ps3",
  shadps4: "ps4",
  ppsspp: "psp",
  dolphin: "dolphin",
};

export const emulatorInstallDirectory = async (
  binary: EmulatorBinary
): Promise<string> => {
  const downloadsRoot = await getDownloadsPath();
  const system = BINARY_TO_SYSTEM[binary];
  return path.join(downloadsRoot, KNOWN_BINARIES[system].displayName);
};

export const installMacosDmg = async (
  dmgPath: string,
  binary: EmulatorBinary,
  installDirectory: string
): Promise<string> => {
  const system = BINARY_TO_SYSTEM[binary];
  const mountDirectory = await fs.promises.mkdtemp(
    path.join(SystemPath.getPath("temp"), "hydra-emulator-dmg-")
  );
  let mounted = false;

  try {
    await execFileAsync(
      "/usr/bin/hdiutil",
      [
        "attach",
        dmgPath,
        "-nobrowse",
        "-readonly",
        "-mountpoint",
        mountDirectory,
      ],
      { timeout: 60_000 }
    );
    mounted = true;

    const sourceBundle = findManagedEmulatorExecutable(
      mountDirectory,
      KNOWN_BINARIES[system]
    );
    if (!sourceBundle || path.extname(sourceBundle).toLowerCase() !== ".app") {
      throw new Error(`No ${binary} app bundle found in disk image`);
    }
    assertValidEmulatorExecutable(sourceBundle);

    const destinationBundle = path.join(
      installDirectory,
      path.basename(sourceBundle)
    );
    await fs.promises.mkdir(installDirectory, { recursive: true });
    await fs.promises.rm(destinationBundle, { recursive: true, force: true });
    await fs.promises.cp(sourceBundle, destinationBundle, {
      recursive: true,
      preserveTimestamps: true,
    });
    assertValidEmulatorExecutable(destinationBundle);
    return destinationBundle;
  } finally {
    if (mounted) {
      await execFileAsync("/usr/bin/hdiutil", ["detach", mountDirectory], {
        timeout: 30_000,
      }).catch((error) => {
        logger.warn("Failed to detach emulator disk image", error);
      });
    }
    await fs.promises.rm(mountDirectory, { recursive: true, force: true });
  }
};

export const addOwnerExecuteBit = async (filePath: string): Promise<void> => {
  const { mode } = await fs.promises.stat(filePath);
  await fs.promises.chmod(filePath, mode | 0o100);
};

export const ensureExtractedExecutableBit = async (
  extractDir: string,
  binary: ManagedExecutableBinary
): Promise<void> => {
  if (process.platform === "win32") return;

  const executable = findManagedEmulatorExecutable(extractDir, binary);
  if (!executable) return;

  await addOwnerExecuteBit(executable);
};

export const extractManagedEmulator = async (
  archivePath: string,
  extractDir: string,
  binary: EmulatorBinary
): Promise<string> => {
  await fs.promises.mkdir(extractDir, { recursive: true });
  await SevenZip.extractFile({ filePath: archivePath, outputPath: extractDir });

  const knownBinary = KNOWN_BINARIES[BINARY_TO_SYSTEM[binary]];
  if (binary === "shadps4") {
    await ensureExtractedExecutableBit(extractDir, knownBinary);
  }

  return requireManagedEmulatorExecutable(extractDir, knownBinary);
};

export const installShadps4Core = async (
  launcherExecutable: string,
  installDirectory: string,
  optionId: string
): Promise<void> => {
  const option = await resolveShadps4CoreOption(process.platform, process.arch);
  if (!option?.downloadUrl) {
    throw new Error("No shadPS4 core release available to install");
  }

  const archivePath = path.join(
    SystemPath.getPath("temp"),
    path.basename(option.fileName ?? option.downloadUrl)
  );
  const extractDir = path.join(installDirectory, SHADPS4_CORE_DIRECTORY);

  try {
    await downloadToFile(option.downloadUrl, archivePath, (loaded, total) => {
      sendProgress({
        binary: "shadps4",
        optionId,
        phase: "downloading",
        loaded,
        total: total ?? undefined,
      });
    });
    sendProgress({ binary: "shadps4", optionId, phase: "extracting" });
    await SevenZip.extractFile({
      filePath: archivePath,
      outputPath: extractDir,
    });
    await ensureExtractedExecutableBit(extractDir, SHADPS4_CORE_BINARY);
    requireManagedEmulatorExecutable(extractDir, SHADPS4_CORE_BINARY);
    await writeShadps4VersionRecord(launcherExecutable, option.version).catch(
      (error) => {
        logger.warn("Failed to record shadPS4 version", error);
      }
    );
  } finally {
    await removeFileQuietly(archivePath);
  }
};
