import fs from "node:fs";
import path from "node:path";
import { logger } from "@main/services/logger";
import { CrossOverDetector } from "../crossover-detector";
import { isInstallerExecutableName } from "@main/helpers/find-game-installer";
import { isRedistributablePath } from "@main/helpers/game-executable-ranking";
import { IGNORE_EXECUTABLES } from "./crossover-discovery-shared";
import type { BottleGameCandidate } from "./crossover-discovery-shared";

export class CrossOverDiscoveryLayer1 {
  public static async findExecutablesInDir(
    current: string,
    depth = 0,
    maxDepth = 3
  ): Promise<string[]> {
    if (depth > maxDepth) return [];
    const exes: string[] = [];
    try {
      const entries = await fs.promises.readdir(current, {
        withFileTypes: true,
      });
      for (const entry of entries) {
        const fullPath = path.join(current, entry.name);
        if (entry.isDirectory()) {
          const lower = entry.name.toLowerCase();
          if (
            lower !== "uninstall" &&
            !lower.includes("redist") &&
            !lower.includes("crashpad")
          ) {
            const nested = await this.findExecutablesInDir(
              fullPath,
              depth + 1,
              maxDepth
            );
            exes.push(...nested);
          }
        } else if (
          entry.isFile() &&
          entry.name.toLowerCase().endsWith(".exe")
        ) {
          const lowerName = entry.name.toLowerCase();
          if (
            !IGNORE_EXECUTABLES.has(lowerName) &&
            !isInstallerExecutableName(lowerName) &&
            !isRedistributablePath(fullPath)
          ) {
            exes.push(fullPath);
          }
        }
      }
    } catch {
      // ignore
    }
    return exes;
  }

  public static pickPrimaryExecutable(
    folderName: string,
    exes: string[]
  ): string {
    if (exes.length === 1) return exes[0];

    const folderClean = folderName.toLowerCase().replace(/[^a-z0-9]/g, "");
    const sorted = [...exes].sort((a, b) => {
      const aName = path
        .basename(a)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      const bName = path
        .basename(b)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

      const aMatch = aName.includes(folderClean) || folderClean.includes(aName);
      const bMatch = bName.includes(folderClean) || folderClean.includes(bName);

      if (aMatch && !bMatch) return -1;
      if (!aMatch && bMatch) return 1;

      return a.length - b.length;
    });

    return sorted[0];
  }

  public static async findBottleGameCandidates(): Promise<
    BottleGameCandidate[]
  > {
    if (process.platform !== "darwin") return [];

    const candidates: BottleGameCandidate[] = [];
    try {
      const bottlesDir = await CrossOverDetector.getBottlesDirectory();
      const bottles = await CrossOverDetector.listBottles(bottlesDir);

      for (const bottle of bottles) {
        const bottlePath = path.join(bottlesDir, bottle);

        const gameRoots = [
          path.join(bottlePath, "drive_c", "Games"),
          path.join(bottlePath, "drive_c", "GOG Games"),
          path.join(
            bottlePath,
            "drive_c",
            "Program Files (x86)",
            "DODI-Repacks"
          ),
          path.join(bottlePath, "drive_c", "Program Files", "DODI-Repacks"),
          path.join(
            bottlePath,
            "drive_c",
            "Program Files (x86)",
            "Steam",
            "steamapps",
            "common"
          ),
          path.join(
            bottlePath,
            "drive_c",
            "Program Files",
            "Steam",
            "steamapps",
            "common"
          ),
        ];

        // Also check external drives in dosdevices
        const dosdevicesDir = path.join(bottlePath, "dosdevices");
        if (fs.existsSync(dosdevicesDir)) {
          const devEntries = await fs.promises
            .readdir(dosdevicesDir)
            .catch(() => [] as string[]);
          for (const dev of devEntries) {
            if (
              dev.startsWith("c") ||
              dev.startsWith("z") ||
              dev.includes("::")
            )
              continue;
            const devPath = path.join(dosdevicesDir, dev);
            try {
              const real = await fs.promises.realpath(devPath);
              for (const sub of [
                "Games",
                "GOG Games",
                "Steam/steamapps/common",
              ]) {
                const extTarget = path.join(real, sub);
                if (fs.existsSync(extTarget)) {
                  gameRoots.push(extTarget);
                }
              }
            } catch {
              // ignore
            }
          }
        }

        for (const root of gameRoots) {
          if (!fs.existsSync(root)) continue;
          const gameDirs = await fs.promises
            .readdir(root, { withFileTypes: true })
            .catch(() => [] as fs.Dirent[]);
          for (const dir of gameDirs) {
            if (!dir.isDirectory()) continue;
            const gameDir = path.join(root, dir.name);

            const foundExes = await this.findExecutablesInDir(gameDir, 0, 3);
            if (foundExes.length > 0) {
              const primaryExe = this.pickPrimaryExecutable(
                dir.name,
                foundExes
              );
              candidates.push({
                title: dir.name,
                executablePath: primaryExe,
                bottleName: bottle,
              });
            }
          }
        }
      }
    } catch (error) {
      logger.warn(
        "[CrossOverDiscovery] Error scanning bottles for game candidates",
        error
      );
    }

    return candidates;
  }

  public static cleanCandidateTitle(rawTitle: string): string {
    return rawTitle
      .replace(/\[[^\]]*\]|\([^\)]*\)/g, " ")
      .replace(
        /\b(DODI-Repacks|DODI|FitGirl|SKIDROW|TENOKE|RUNE|FLT|Razor1911|CODEX|RELOADED|GOG|Repack|Portable|Build|Update|v?\d+(\.\d+)+)\b/gi,
        " "
      )
      .replace(/Digital Sound and Art Gallery/gi, " ")
      .replace(/[_.-]+/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/\s+/g, " ")
      .trim();
  }
}
