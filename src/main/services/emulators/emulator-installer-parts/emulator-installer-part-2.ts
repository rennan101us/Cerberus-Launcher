import { shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { EmulatorBinary, EmulatorInstallResult } from "@types";
import { logger } from "../../logger";
import { SystemPath } from "../../system-path";
import { downloadToFile, removeFileQuietly } from "../../download-to-file";
import { isKnownEmulatorBinary } from "../known-binaries";
import { assertValidEmulatorExecutable } from "../validate-emulator-executable";
import { resolveEmulatorInstallOptions, emulatorInstallDirectory, sendProgress, runWindowsInstaller, addOwnerExecuteBit, installMacosDmg, extractManagedEmulator, installShadps4Core } from "./emulator-installer-part-1";

export const downloadAndInstallEmulator = async (
  binary: EmulatorBinary,
  optionId: string
): Promise<EmulatorInstallResult> => {
  if (!isKnownEmulatorBinary(binary)) {
    return { ok: false, reason: "invalid_binary" };
  }

  const options = await resolveEmulatorInstallOptions(binary);
  const option = options.find((candidate) => candidate.id === optionId);

  if (!option || option.kind === "link" || !option.downloadUrl) {
    return { ok: false, reason: "option_not_installable" };
  }

  const fileName = path.basename(option.fileName ?? option.downloadUrl);
  const isAppImage = option.kind === "linux-appimage";
  const installDirectory = await emulatorInstallDirectory(binary);
  const dest = isAppImage
    ? path.join(installDirectory, fileName)
    : path.join(SystemPath.getPath("temp"), fileName);

  const removeTempDownload = async () => {
    if (!isAppImage) await removeFileQuietly(dest);
  };

  try {
    if (isAppImage) {
      await fs.promises.mkdir(installDirectory, { recursive: true });
    }
    sendProgress({ binary, optionId, phase: "downloading", loaded: 0 });
    await downloadToFile(option.downloadUrl, dest, (loaded, total) => {
      sendProgress({
        binary,
        optionId,
        phase: "downloading",
        loaded,
        total: total ?? undefined,
      });
    });

    if (option.kind === "windows-installer") {
      sendProgress({ binary, optionId, phase: "running" });
      const ok = await runWindowsInstaller(dest);
      sendProgress({
        binary,
        optionId,
        phase: ok ? "done" : "error",
        path: dest,
        reason: ok ? undefined : "launch_failed",
      });
      await removeTempDownload();
      return ok
        ? { ok: true, path: dest }
        : { ok: false, reason: "launch_failed" };
    }

    if (option.kind === "linux-appimage") {
      await addOwnerExecuteBit(dest);
      assertValidEmulatorExecutable(dest);
      shell.showItemInFolder(dest);
      sendProgress({ binary, optionId, phase: "done", path: dest });
      return { ok: true, path: dest };
    }

    if (option.kind === "macos-dmg") {
      sendProgress({ binary, optionId, phase: "extracting" });
      const appBundle = await installMacosDmg(dest, binary, installDirectory);
      await removeTempDownload();
      shell.showItemInFolder(appBundle);
      sendProgress({ binary, optionId, phase: "done", path: appBundle });
      return { ok: true, path: appBundle };
    }

    sendProgress({ binary, optionId, phase: "extracting" });
    const extractDir = installDirectory;
    const executable = await extractManagedEmulator(dest, extractDir, binary);
    await removeTempDownload();
    if (binary === "shadps4") {
      await installShadps4Core(executable, installDirectory, optionId);
    }
    shell.showItemInFolder(executable);
    sendProgress({ binary, optionId, phase: "done", path: extractDir });
    return { ok: true, path: extractDir };
  } catch (error) {
    logger.error("Failed to install emulator", error);
    await removeFileQuietly(dest);
    sendProgress({
      binary,
      optionId,
      phase: "error",
      reason: "install_failed",
    });
    return { ok: false, reason: "install_failed" };
  }
};
