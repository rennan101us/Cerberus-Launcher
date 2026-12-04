import fs from "node:fs";
import path from "node:path";
import type { Game } from "@types";
import { Ludusavi } from "@main/services/ludusavi";
import { ICloudSaveService } from "@main/services/icloud-save-service";
import { ENGINE_SUBDIR_NAMES, normalizeAlphaNum, isSafeRemovableInstallDir, findUninstallerInDirectory, deduplicateExistingPaths } from "./uninstall-shared";

export class GameUninstallServiceLayer1 {
  protected static resolveWindowsInstallDir(
    executablePath?: string | null,
    otherExecutablePaths: string[] = []
  ): string | null {
    if (!executablePath || !fs.existsSync(executablePath)) return null;

    const others = otherExecutablePaths
      .filter(Boolean)
      .map((p) => path.resolve(p).toLowerCase());
    const containsOtherGame = (dir: string) => {
      const prefix = path.resolve(dir).toLowerCase() + path.sep;
      return others.some((o) => o.startsWith(prefix));
    };

    let candidate = path.dirname(path.resolve(executablePath));

    for (let step = 0; step < 2; step++) {
      const baseLower = path.basename(candidate).toLowerCase();
      const isEngineSubdir = ENGINE_SUBDIR_NAMES.has(baseLower);

      // The candidate already has its own uninstaller: it is the game root.
      if (
        !isEngineSubdir &&
        findUninstallerInDirectory(candidate, 0) !== null
      ) {
        break;
      }

      const parent = path.dirname(candidate);
      const parentHasDirectUninstaller =
        findUninstallerInDirectory(parent, 0) !== null;

      if (
        (isEngineSubdir || parentHasDirectUninstaller) &&
        isSafeRemovableInstallDir(parent) &&
        !containsOtherGame(parent)
      ) {
        candidate = parent;
        continue;
      }
      break;
    }

    if (containsOtherGame(candidate)) return null;
    return isSafeRemovableInstallDir(candidate) ? candidate : null;
  }

  protected static async collectWindowsShortcutPaths(
    bottleDir: string,
    gameTitle: string
  ): Promise<string[]> {
    const normalizedTitle = normalizeAlphaNum(gameTitle);
    if (normalizedTitle.length < 4 || !fs.existsSync(bottleDir)) return [];

    const matches: string[] = [];
    const usersDir = path.join(bottleDir, "drive_c", "users");
    const searchRoots: string[] = [
      path.join(
        bottleDir,
        "drive_c",
        "ProgramData",
        "Microsoft",
        "Windows",
        "Start Menu"
      ),
    ];

    if (fs.existsSync(usersDir)) {
      try {
        for (const u of fs.readdirSync(usersDir, { withFileTypes: true })) {
          if (!u.isDirectory()) continue;
          searchRoots.push(path.join(usersDir, u.name, "Desktop"));
          searchRoots.push(
            path.join(
              usersDir,
              u.name,
              "AppData",
              "Roaming",
              "Microsoft",
              "Windows",
              "Start Menu"
            )
          );
        }
      } catch {
        // ignore
      }
    }

    const walkShortcuts = (dir: string, depth: number) => {
      if (!fs.existsSync(dir)) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (depth < 3) walkShortcuts(fullPath, depth + 1);
          continue;
        }
        if (!entry.isFile()) continue;
        const lower = entry.name.toLowerCase();
        if (!lower.endsWith(".lnk") && !lower.endsWith(".url")) continue;
        const stemAlpha = normalizeAlphaNum(path.parse(entry.name).name);
        if (stemAlpha && stemAlpha.includes(normalizedTitle)) {
          matches.push(fullPath);
        }
      }
    };

    for (const root of searchRoots) {
      walkShortcuts(root, 0);
    }

    return matches;
  }

  protected static async findWindowsSavePaths(
    game: Game,
    bottleDir: string | null
  ): Promise<string[]> {
    const candidates: string[] = [];

    try {
      const preview = await Ludusavi.previewGame(
        game.shop,
        game.objectId,
        bottleDir
      );
      if (preview) {
        for (const entry of Object.values(preview.games ?? {})) {
          if (!entry?.files) continue;
          for (const [filePath, info] of Object.entries(entry.files)) {
            if (info.change !== "Removed") {
              candidates.push(filePath);
            }
          }
        }
      }
    } catch {
      // non-fatal
    }

    if (candidates.length === 0) {
      try {
        const info = await ICloudSaveService.getGameSaveInfo(
          game.shop,
          game.objectId
        );
        for (const p of info.localSavePaths ?? []) {
          candidates.push(p);
        }
        if (info.customSavePath) {
          candidates.push(info.customSavePath);
        }
      } catch {
        // non-fatal
      }
    }

    return deduplicateExistingPaths(candidates);
  }
}
