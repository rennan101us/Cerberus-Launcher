import fs from "node:fs";
import path from "node:path";
import { logger } from "../../logger";
import { CrossOverRunnerLayer1 } from "./crossover-runner-layer-1";
import { KNOWN_PLAYER_INI_FILES } from "./crossover-runner-shared";

export class CrossOverRunnerLayer2 extends CrossOverRunnerLayer1 {
  public static async applyPlayerNameToEnvironmentAndGame(
    playerName: string,
    bottleDir: string,
    gameExecutablePath: string,
    env: Record<string, string>
  ): Promise<void> {
    const cleanName = playerName.trim() || "Jogador";
    env.USERNAME = cleanName;
    env.USER = cleanName;
    env.LOGNAME = cleanName;
    env.STEAM_PLAYER_NAME = cleanName;

    // 1. Update global Goldberg / GSE settings in the bottle
    const globalSettingsDirs = [
      path.join(
        bottleDir,
        "drive_c",
        "users",
        "crossover",
        "AppData",
        "Roaming",
        "Goldberg SteamEmu Saves",
        "settings"
      ),
      path.join(
        bottleDir,
        "drive_c",
        "users",
        "crossover",
        "AppData",
        "Roaming",
        "GSE Saves",
        "settings"
      ),
    ];

    for (const settingsDir of globalSettingsDirs) {
      try {
        await fs.promises.mkdir(settingsDir, { recursive: true });
        await Promise.all([
          fs.promises.writeFile(
            path.join(settingsDir, "account_name.txt"),
            `${cleanName}\n`,
            "utf8"
          ),
          fs.promises.writeFile(
            path.join(settingsDir, "force_account_name.txt"),
            `${cleanName}\n`,
            "utf8"
          ),
        ]);
      } catch {
        // non-fatal
      }
    }

    // 2. Update Wine user.reg LastGameNameUsed under [Software\\Valve\\Steam]
    try {
      const userRegPath = path.join(bottleDir, "user.reg");
      if (fs.existsSync(userRegPath)) {
        const regContent = await fs.promises.readFile(userRegPath, "utf8");
        const escaped = cleanName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        if (regContent.includes('"LastGameNameUsed"=')) {
          const updated = regContent.replace(
            /"LastGameNameUsed"="[^"]*"/g,
            `"LastGameNameUsed"="${escaped}"`
          );
          if (updated !== regContent) {
            await fs.promises.writeFile(userRegPath, updated, "utf8");
          }
        }
      }
    } catch {
      // non-fatal
    }

    // 3. Scan game directory for local INI files and steam_settings folders
    const scanRoot = this.resolveGameScanRoot(gameExecutablePath);
    const updateDirConfigs = async (dir: string, depth: number) => {
      if (depth > 3) return;
      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const lower = entry.name.toLowerCase();

        if (entry.isDirectory()) {
          if (lower === "steam_settings" || lower === "settings") {
            try {
              const hasSteamMarker =
                lower === "steam_settings" ||
                fs.existsSync(path.join(fullPath, "account_name.txt")) ||
                fs.existsSync(path.join(fullPath, "force_account_name.txt")) ||
                fs.existsSync(path.join(fullPath, "steam_appid.txt")) ||
                fs.existsSync(path.join(fullPath, "configs.user.ini"));
              if (hasSteamMarker) {
                await Promise.all([
                  fs.promises.writeFile(
                    path.join(fullPath, "account_name.txt"),
                    `${cleanName}\n`,
                    "utf8"
                  ),
                  fs.promises.writeFile(
                    path.join(fullPath, "force_account_name.txt"),
                    `${cleanName}\n`,
                    "utf8"
                  ),
                ]);
              }
            } catch {
              // ignore
            }
          }
          if (
            !lower.startsWith(".") &&
            lower !== "redist" &&
            lower !== "_commonredist"
          ) {
            await updateDirConfigs(fullPath, depth + 1);
          }
        } else if (entry.isFile() && KNOWN_PLAYER_INI_FILES.has(lower)) {
          try {
            const raw = await fs.promises.readFile(fullPath, "utf8");
            const updated = raw.replace(
              /^(\s*(?:UserName|AccountName|PlayerName|PersonaName|account_name)\s*=\s*)(.*)$/gim,
              `$1${cleanName}`
            );
            if (updated !== raw) {
              await fs.promises.writeFile(fullPath, updated, "utf8");
              logger.info(
                `[BloodWine] Applied player name '${cleanName}' to ${fullPath}`
              );
            }
          } catch {
            // ignore read-only or locked files
          }
        }
      }
    };

    await updateDirConfigs(scanRoot, 0).catch(() => {});
  }

  public static async ensureExternalVolumeDriveMapping(
    posixPath: string,
    bottleDir: string
  ): Promise<void> {
    const absPath = path.resolve(posixPath);
    const volMatch = absPath.match(/^(\/Volumes\/[^/]+)/);
    if (!volMatch?.[1]) return;

    const volumeRoot = volMatch[1];
    const resolvedVolumeRoot = await fs.promises
      .realpath(volumeRoot)
      .catch(() => volumeRoot);
    const dosdevicesDir = path.join(bottleDir, "dosdevices");

    try {
      await fs.promises.mkdir(dosdevicesDir, { recursive: true });
      const entries = await fs.promises.readdir(dosdevicesDir);
      const existingSet = new Set(entries.map((entry) => entry.toLowerCase()));

      for (const entry of entries) {
        if (!/^[a-z]:$/i.test(entry)) continue;
        const linkPath = path.join(dosdevicesDir, entry);
        try {
          const target = await fs.promises.realpath(linkPath);
          if (target === resolvedVolumeRoot || target === volumeRoot) {
            return;
          }
        } catch {
          // Ignore broken symlinks
        }
      }

      const candidateLetters = [
        "d",
        "e",
        "f",
        "g",
        "h",
        "i",
        "j",
        "k",
        "l",
        "m",
        "n",
        "o",
        "p",
        "q",
        "r",
        "s",
        "t",
        "u",
        "v",
        "w",
        "x",
      ];
      const freeLetter = candidateLetters.find(
        (letter) => !existingSet.has(`${letter}:`)
      );
      if (!freeLetter) return;

      await fs.promises.symlink(
        volumeRoot,
        path.join(dosdevicesDir, `${freeLetter}:`)
      );
      logger.info(
        `[BloodWine] Mapped external volume ${volumeRoot} -> ${freeLetter.toUpperCase()}:`
      );
    } catch (error) {
      logger.warn("[BloodWine] Failed to map external volume drive", error);
    }
  }
}
