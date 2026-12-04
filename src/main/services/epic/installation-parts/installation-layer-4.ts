import fs from "node:fs/promises";
import path from "node:path";
import { isRecord } from "../auth-protocol.js";
import { withEpicTiming } from "../timing.js";
import { resolveEpicWindowsPath } from "../windows-path.js";
import { EpicManagedError, type EpicManagedTarget } from "../legendary-managed-runtime.js";
import { EpicInstallationServiceLayer3 } from "./installation-layer-3";
import { isSafeEpicArtifact, isPathContained, readManagedJson } from "./installation-shared";
import type { EpicInstalledGame } from "./installation-shared";

export class EpicInstallationServiceLayer4 extends EpicInstallationServiceLayer3 {
  async readInstalled(
    target: EpicManagedTarget,
    expectedObjectId?: string,
    expectedInstallPath?: string
  ): Promise<EpicInstalledGame | null> {
    let value;
    try {
      value = await readManagedJson(
        path.join(this.runtime.workspace(target), "installed.json")
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    if (!isRecord(value)) throw new EpicManagedError("invalid-response");
    const raw = value[target.artifactId];
    if (raw === undefined) return null;
    if (
      !isRecord(raw) ||
      raw.app_name !== target.artifactId ||
      raw.platform !== target.platform ||
      raw.is_dlc === true ||
      raw.is_preloaded === true ||
      typeof raw.version !== "string" ||
      !raw.version ||
      typeof raw.install_path !== "string" ||
      !path.isAbsolute(raw.install_path) ||
      typeof raw.executable !== "string" ||
      !raw.executable ||
      !Number.isSafeInteger(raw.install_size) ||
      Number(raw.install_size) <= 0
    )
      throw new EpicManagedError("installation-incomplete");
    const metadata = await this.metadata(target, expectedObjectId);
    const installPath = await fs.realpath(raw.install_path).catch(() => null);
    if (!installPath) return null;
    const installStat = await fs.lstat(raw.install_path);
    if (
      !installStat.isDirectory() ||
      installStat.isSymbolicLink() ||
      path.relative(raw.install_path, installPath) !== ""
    )
      throw new EpicManagedError("invalid-path");
    if (expectedInstallPath) {
      const expected = await fs.realpath(expectedInstallPath).catch(() => null);
      if (!expected || path.relative(expected, installPath) !== "")
        throw new EpicManagedError("invalid-path");
    }
    // Legendary strips a manifest-root slash and resolves relative to install_path.
    const manifestExe = raw.executable.replaceAll("\\", "/");
    if (/^[a-zA-Z]:/.test(manifestExe) || manifestExe.startsWith("//"))
      throw new EpicManagedError("invalid-path");
    const normalizedExe = manifestExe
      .replace(/^\/+/, "")
      .replaceAll("/", path.sep);
    if (path.isAbsolute(normalizedExe))
      throw new EpicManagedError("invalid-path");
    const candidate = path.resolve(installPath, normalizedExe);
    if (!isPathContained(installPath, candidate))
      throw new EpicManagedError("invalid-path");
    const executablePath = await resolveEpicWindowsPath(
      installPath,
      normalizedExe
    );
    if (
      !executablePath ||
      !isPathContained(installPath, executablePath) ||
      !(await fs.stat(executablePath)).isFile()
    )
      return null;
    // Keep ownership and path validation strict even for an unfinished install.
    if (raw.needs_verification === true)
      throw new EpicManagedError("installation-incomplete");
    return {
      ...raw,
      raw,
      metadata,
      app_name: target.artifactId,
      platform: target.platform,
      version: raw.version,
      install_path: raw.install_path,
      executable: raw.executable,
      install_size: Number(raw.install_size),
      installPath,
      executablePath,
    } as EpicInstalledGame;
  }

  async readInstalledForRepair(
    target: EpicManagedTarget,
    expectedObjectId?: string,
    expectedInstallPath?: string
  ): Promise<EpicInstalledGame | null> {
    try {
      return await withEpicTiming("installation.read-installed", () =>
        this.readInstalled(target, expectedObjectId, expectedInstallPath)
      );
    } catch (error) {
      if (
        error instanceof EpicManagedError &&
        error.code === "installation-incomplete"
      )
        return null;
      throw error;
    }
  }

  async readInstalledDlcs(
    target: EpicManagedTarget,
    installPath: string
  ): Promise<Map<string, string>> {
    const value = await readManagedJson(
      path.join(this.runtime.workspace(target), "installed.json")
    ).catch(() => null);
    if (!isRecord(value)) return new Map();
    const candidates = Object.entries(value).flatMap(([artifactId, entry]) =>
      artifactId !== target.artifactId &&
      isSafeEpicArtifact(artifactId) &&
      isRecord(entry) &&
      entry.is_dlc === true &&
      entry.app_name === artifactId &&
      typeof entry.version === "string" &&
      entry.version &&
      entry.needs_verification !== true &&
      typeof entry.install_path === "string"
        ? [
            {
              artifactId,
              version: entry.version,
              installPath: entry.install_path,
            },
          ]
        : []
    );
    const paths = await Promise.all(
      candidates.map((candidate) =>
        fs.realpath(candidate.installPath).catch(() => null)
      )
    );
    return new Map(
      candidates
        .filter((_, index) => paths[index] === installPath)
        .map(({ artifactId, version }) => [artifactId, version])
    );
  }
}
