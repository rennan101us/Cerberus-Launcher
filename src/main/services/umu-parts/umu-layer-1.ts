import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { SystemPath } from "../system-path";
import { logger } from "../logger";
import type { ProtonVersion } from "@types";
import { getSteamLibraryFolders } from "../steam";
import { UmuUpdater } from "../umu-updater";
import { spawnSupervisedUmu } from "../umu-supervised-process";
import { EPIC_LINUX_MANAGED_UMU_MAX_BYTES } from "../epic/linux-runtime-constants.js";
import supervisedRuntimeManifest from "../../../shared/epic-linux-runtime-manifest.json";
import { findFlatpakCompatibilityTools, getFlatpakInstallationRoots } from "../flatpak-compatibility-tools";
import { isValidProtonDirectory, getVersionName, getBundledUmuBinaryPath, STEAM_ROOT_SEGMENTS } from "./umu-shared";

export class UmuLayer1 {
  protected static readonly supervisedFallbacks = new Set<string>();

  public static launchSupervised = spawnSupervisedUmu;

  public static getSupervisedBinaryPath() {
    return getBundledUmuBinaryPath();
  }

  public static getSupervisedRuntime() {
    const managed = UmuUpdater.getManagedBinaryPath();
    const allowed = supervisedRuntimeManifest.umu
      .compatibleManagedRuntimes as Array<{ version: string; sha256: string }>;
    if (managed) {
      const version = path.basename(path.dirname(managed));
      const contract = allowed.find((entry) => entry.version === version);
      if (contract) {
        const info = fs.statSync(managed);
        if (
          info.isFile() &&
          info.size <= EPIC_LINUX_MANAGED_UMU_MAX_BYTES &&
          createHash("sha256")
            .update(fs.readFileSync(managed))
            .digest("hex") === contract.sha256
        )
          return { binaryPath: managed, ...contract };
      }
      if (!this.supervisedFallbacks.has(version)) {
        this.supervisedFallbacks.add(version);
        logger.info("Using bundled UMU for managed integrations", {
          version: supervisedRuntimeManifest.umu.version,
          reason: "protocol-not-validated",
        });
      }
    }
    return {
      binaryPath: getBundledUmuBinaryPath(),
      version: supervisedRuntimeManifest.umu.version,
      sha256: supervisedRuntimeManifest.umu.sha256,
    };
  }

  public static isValidProtonPath(protonPath: string) {
    return isValidProtonDirectory(protonPath);
  }

  public static async getInstalledProtonVersions(): Promise<ProtonVersion[]> {
    const homePath = SystemPath.getPath("home");
    const steamRoots = STEAM_ROOT_SEGMENTS.map((segments) =>
      path.join(homePath, ...segments)
    );
    const libraryFolders = await getSteamLibraryFolders().catch(() => []);

    const steamCommonPaths = [
      ...new Set(
        [...steamRoots, ...libraryFolders].map((root) =>
          path.join(root, "steamapps", "common")
        )
      ),
    ];
    const compatibilityToolPaths = [
      ...steamRoots.map((root) => path.join(root, "compatibilitytools.d")),
      path.join("/usr", "share", "steam", "compatibilitytools.d"),
    ];

    const versions: ProtonVersion[] = [];

    for (const steamCommonPath of steamCommonPaths) {
      if (!fs.existsSync(steamCommonPath)) {
        continue;
      }

      const steamCommonEntries = await fs.promises
        .readdir(steamCommonPath, { withFileTypes: true })
        .catch(() => [] as fs.Dirent[]);

      for (const entry of steamCommonEntries) {
        if (!entry.isDirectory() || !entry.name.startsWith("Proton")) {
          continue;
        }

        const candidatePath = path.join(steamCommonPath, entry.name);

        if (!isValidProtonDirectory(candidatePath)) {
          continue;
        }

        const realPath = await fs.promises.realpath(candidatePath);

        versions.push({
          name: getVersionName(realPath),
          path: realPath,
          source: "steam",
        });
      }
    }

    for (const compatibilityToolPath of compatibilityToolPaths) {
      if (!fs.existsSync(compatibilityToolPath)) {
        continue;
      }

      const compatibilityToolEntries = await fs.promises
        .readdir(compatibilityToolPath, { withFileTypes: true })
        .catch(() => [] as fs.Dirent[]);

      for (const entry of compatibilityToolEntries) {
        if (!entry.isDirectory()) {
          continue;
        }

        const candidatePath = path.join(compatibilityToolPath, entry.name);

        if (!isValidProtonDirectory(candidatePath)) {
          continue;
        }

        const realPath = await fs.promises.realpath(candidatePath);

        versions.push({
          name: getVersionName(realPath),
          path: realPath,
          source: "compatibility_tools",
        });
      }
    }

    const flatpakTools = await findFlatpakCompatibilityTools(
      getFlatpakInstallationRoots(homePath),
      isValidProtonDirectory
    ).catch(() => []);

    for (const tool of flatpakTools) {
      versions.push({ ...tool, source: "compatibility_tools" });
    }

    const uniqueVersions = new Map<string, ProtonVersion>();

    for (const version of versions) {
      uniqueVersions.set(version.path, version);
    }

    return Array.from(uniqueVersions.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }
}
