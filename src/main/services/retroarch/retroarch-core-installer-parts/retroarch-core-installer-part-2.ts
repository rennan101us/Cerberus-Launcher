import { shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { RetroArchInstallResult } from "@types";
import { getDownloadsPath } from "@main/events/helpers/get-downloads-path";
import { logger } from "../../logger";
import { SevenZip } from "../../7zip";
import { SystemPath } from "../../system-path";
import { downloadToFile, removeFileQuietly } from "../../download-to-file";
import { getRetroArchVersion } from "../detect-retroarch";
import { removeDirectoryQuietly, swapDirectory } from "../swap-directory";
import { resolveRetroArchInstallOptions } from "../retroarch-install-sources";
import { updateRetroArchConfig } from "../retroarch-repository";
import { sendInstallProgress, findExecutableInDir } from "./retroarch-core-installer-part-1";

export const downloadAndInstallRetroArch = async (
  optionId: string
): Promise<RetroArchInstallResult> => {
  const options = await resolveRetroArchInstallOptions();
  const option = options.find((candidate) => candidate.id === optionId);

  if (!option || option.kind === "link" || !option.downloadUrl) {
    logger.error("RetroArch install option is not installable", { optionId });
    return { ok: false, reason: "option_not_installable" };
  }

  const fileName = path.basename(option.fileName ?? option.downloadUrl);
  const archivePath = path.join(SystemPath.getPath("temp"), fileName);
  const downloadsRoot = await getDownloadsPath();
  const extractDir = path.join(downloadsRoot, "RetroArch");
  const stagingDir = `${extractDir}-staging`;

  const removeArchive = async () => {
    await removeFileQuietly(archivePath);
  };

  try {
    sendInstallProgress({ optionId, phase: "downloading", loaded: 0 });
    await downloadToFile(option.downloadUrl, archivePath, (loaded, total) => {
      sendInstallProgress({
        optionId,
        phase: "downloading",
        loaded,
        total: total ?? undefined,
      });
    });

    sendInstallProgress({ optionId, phase: "extracting" });
    await removeDirectoryQuietly(stagingDir);
    await fs.promises.mkdir(stagingDir, { recursive: true });
    await SevenZip.extractFile({
      filePath: archivePath,
      outputPath: stagingDir,
    });
    await removeArchive();

    const stagedExecutable =
      process.platform === "win32"
        ? findExecutableInDir(stagingDir, (name) => name === "retroarch.exe")
        : findExecutableInDir(stagingDir, (name) => name.endsWith(".appimage"));

    if (!stagedExecutable) {
      logger.error("No RetroArch executable found in extracted archive", {
        optionId,
        downloadUrl: option.downloadUrl,
        stagingDir,
      });
      await removeDirectoryQuietly(stagingDir);
      sendInstallProgress({
        optionId,
        phase: "error",
        reason: "executable_not_found",
      });
      return { ok: false, reason: "executable_not_found" };
    }

    const relativeExecutable = path.relative(stagingDir, stagedExecutable);
    const executablePath = path.join(extractDir, relativeExecutable);

    await swapDirectory(stagingDir, extractDir, async () => {
      if (process.platform !== "win32") {
        const { mode } = await fs.promises.stat(executablePath);
        await fs.promises.chmod(executablePath, mode | 0o100);
      }

      await updateRetroArchConfig((current) => ({
        ...current,
        executablePath,
        detectedVersion:
          getRetroArchVersion(executablePath) ?? option.version ?? null,
        detectedAt: Date.now(),
      }));
    });

    shell.showItemInFolder(executablePath);
    sendInstallProgress({ optionId, phase: "done", path: executablePath });
    return { ok: true, path: executablePath };
  } catch (error) {
    logger.error("Failed to install RetroArch", error);
    await removeArchive();
    await removeDirectoryQuietly(stagingDir);
    sendInstallProgress({ optionId, phase: "error", reason: "install_failed" });
    return { ok: false, reason: "install_failed" };
  }
};
