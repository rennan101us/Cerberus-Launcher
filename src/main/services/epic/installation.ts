import fs from "node:fs/promises";
import path from "node:path";
import { isRecord } from "./auth-protocol.js";
import { EPIC_INSTALL_OPTIONS_TIMEOUT_MS, EPIC_IMPORT_VERIFY_TIMEOUT_MS } from "./constants.js";
import { EpicManagedError, epicOwnerMatches, type EpicManagedTarget } from "./legendary-managed-runtime.js";
import { EpicInstallationServiceLayer5 } from "./installation-parts/installation-layer-5";
import { assertLegendarySucceeded, epicManagedTarget, readManagedJson, writeManagedJson, forgetEpicInstalledEntries } from "./installation-parts/installation-shared";
import type { EpicOwnedGame, EpicInstalledGame } from "./installation-parts/installation-shared";
export * from "./installation-parts/installation-shared";

export class EpicInstallationService extends EpicInstallationServiceLayer5 {
  async confirmPrerequisites(
    target: EpicManagedTarget,
    installed: EpicInstalledGame,
    signal: AbortSignal
  ) {
    if (!installed.prereq_info) return;
    await this.runtime.serializeWorkspace(
      target,
      async (directory) => {
        this.runtime.assertCurrent(target, signal);
        const file = path.join(directory, "installed.json");
        const values = await readManagedJson(file);
        const entry = isRecord(values) ? values[target.artifactId] : null;
        if (
          !isRecord(values) ||
          !isRecord(entry) ||
          !isRecord(entry.prereq_info) ||
          entry.version !== installed.version ||
          entry.install_path !== installed.install_path
        )
          throw new EpicManagedError("installation-incomplete");
        entry.prereq_info.installed = true;
        await writeManagedJson(file, values);
      },
      signal
    );
  }

  async folderName(target: EpicManagedTarget, objectId: string) {
    const entry = await this.metadata(target, objectId);
    return this.folderNameFromMetadata(entry, target);
  }

  async bind(
    owned: EpicOwnedGame,
    target: EpicManagedTarget,
    installed: EpicInstalledGame,
    signal?: AbortSignal
  ) {
    this.runtime.assertCurrent(target, signal);
    const updated = await this.options.updateGame(
      owned.game.objectId,
      (latest) => {
        this.runtime.assertCurrent(target, signal);
        if (
          latest.isDeleted ||
          latest.shop !== "epic" ||
          latest.objectId !== owned.game.objectId
        )
          throw new EpicManagedError("game-not-owned");
        if (
          !latest.hasActiveEpicImport ||
          latest.epicImportScope?.connectionId !==
            target.connection.connectionId ||
          latest.epicImportScope.environment !== target.auth.environment ||
          latest.epicImportScope.userId !== target.auth.userId
        )
          throw new EpicManagedError("stale-connection");
        const sameInstallation =
          latest.epicInstallation &&
          epicOwnerMatches(latest.epicInstallation.owner, target.owner) &&
          latest.epicInstallation.artifactId === target.artifactId &&
          latest.epicInstallation.platform === target.platform;
        return {
          executablePath: installed.executablePath,
          executablePathUpdatedAt: new Date(),
          installedSizeInBytes: installed.install_size,
          epicInstallation: {
            ...(sameInstallation ? latest.epicInstallation : {}),
            owner: target.owner,
            artifactId: target.artifactId,
            platform: target.platform,
          },
        };
      }
    );
    if (!updated) throw new EpicManagedError("game-not-owned");
    return updated;
  }

  protected async needsVerification(target: EpicManagedTarget) {
    const value = await readManagedJson(
      path.join(this.runtime.workspace(target), "installed.json")
    ).catch(() => null);
    const entry = isRecord(value) ? value[target.artifactId] : null;
    return isRecord(entry) && entry.needs_verification === true;
  }

  protected async markVerified(
    target: EpicManagedTarget,
    installPath: string,
    signal: AbortSignal
  ) {
    await this.runtime.serializeWorkspace(
      target,
      async (directory) => {
        const file = path.join(directory, "installed.json");
        const values = await readManagedJson(file);
        const entry = isRecord(values) ? values[target.artifactId] : null;
        if (
          !isRecord(values) ||
          !isRecord(entry) ||
          typeof entry.install_path !== "string" ||
          (await fs.realpath(entry.install_path).catch(() => null)) !==
            installPath
        )
          throw new EpicManagedError("installation-incomplete");
        entry.needs_verification = false;
        await writeManagedJson(file, values);
      },
      signal
    );
  }

  async forgetInstallation(target: EpicManagedTarget) {
    await this.runtime.serializeWorkspace(target, async (directory) => {
      const file = path.join(directory, "installed.json");
      let value;
      try {
        value = await readManagedJson(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
      if (!isRecord(value)) throw new EpicManagedError("invalid-response");
      forgetEpicInstalledEntries(value, target.artifactId);
      await writeManagedJson(file, value);
    });
  }

  async importExisting(
    objectId: string,
    store: { artifactId: string; installLocation: string },
    signal: AbortSignal
  ) {
    const owned = await this.capture(objectId, signal);
    if (owned.game.epicInstallation)
      throw new EpicManagedError("operation-in-progress");
    const target = epicManagedTarget(owned, store.artifactId, "Windows");
    this.assertAlias(owned, target);
    const installPath = await fs
      .realpath(store.installLocation)
      .catch(() => null);
    if (!installPath) throw new EpicManagedError("installation-missing");
    const [installStat, storeStat] = await Promise.all([
      fs.lstat(installPath),
      fs.lstat(path.join(installPath, ".egstore")).catch(() => null),
    ]);
    if (
      !installStat.isDirectory() ||
      installStat.isSymbolicLink() ||
      !storeStat?.isDirectory()
    )
      throw new EpicManagedError("invalid-path");
    try {
      // Legendary also writes the game's metadata that readInstalled validates.
      assertLegendarySucceeded(
        await this.runtime.runRaw(
          target,
          [
            "-y",
            "import",
            target.artifactId,
            installPath,
            "--platform",
            "Windows",
          ],
          { signal, timeout: EPIC_INSTALL_OPTIONS_TIMEOUT_MS }
        )
      );
      this.runtime.assertCurrent(target, signal);
      if (await this.needsVerification(target)) {
        const verified = await this.runtime.runRaw(
          target,
          ["verify", target.artifactId],
          { signal, timeout: EPIC_IMPORT_VERIFY_TIMEOUT_MS }
        );
        assertLegendarySucceeded(verified);
        if (
          !`${verified.stdout}\n${verified.stderr}`.includes(
            "Verification finished successfully."
          )
        )
          throw new EpicManagedError("installation-incomplete");
        await this.markVerified(target, installPath, signal);
      }
      const installed = await this.readInstalled(target, objectId, installPath);
      if (!installed) throw new EpicManagedError("installation-incomplete");
      await this.bind(owned, target, installed, signal);
      return { owned, target, installed };
    } catch (error) {
      // An unverifiable store install stays a normal download in Hydra.
      await this.forgetInstallation(target).catch(() => undefined);
      throw error;
    }
  }
}
