import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { Game, NxGameRuntimeConfig } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { updateGameRecord } from "@main/services/game-record-updater";
import { ControllerProfileService } from "@main/services/controllers/controller-profile-service";
import { NxPathsService } from "../nx-paths";
import { NxRuntimeConfigServiceLayer4 } from "./nx-runtime-config-layer-4";

export class NxRuntimeConfigServiceLayer5 extends NxRuntimeConfigServiceLayer4 {
  protected static syncAppInfoPlist(
    appPath: string,
    enableGameMode: boolean,
    gameLanguage: string | null
  ): void {
    const plistPath = path.join(appPath, "Contents", "Info.plist");
    if (!fs.existsSync(plistPath)) return;
    try {
      let currentGameMode: boolean | undefined;
      try {
        const raw = execFileSync(
          "/usr/bin/plutil",
          ["-convert", "json", "-o", "-", plistPath],
          { encoding: "utf8", timeout: 3000 }
        );
        const parsedBefore = JSON.parse(raw) as {
          LSSupportsGameMode?: boolean;
        };
        currentGameMode = parsedBefore.LSSupportsGameMode;
      } catch {
        currentGameMode = undefined;
      }

      const gameModeChanged = currentGameMode !== enableGameMode;
      if (gameModeChanged) {
        execFileSync(
          "/usr/bin/plutil",
          [
            "-replace",
            "LSSupportsGameMode",
            "-bool",
            enableGameMode ? "YES" : "NO",
            plistPath,
          ],
          { timeout: 3000 }
        );

        const lsregisterCandidates = [
          "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister",
          "/System/Library/Frameworks/CoreServices.framework/Versions/A/Frameworks/LaunchServices.framework/Versions/A/Support/lsregister",
        ];
        const lsregister = lsregisterCandidates.find((p) => fs.existsSync(p));
        if (lsregister) {
          try {
            execFileSync(lsregister, ["-f", appPath], { timeout: 3000 });
          } catch {
            // non-fatal
          }
        }
      }

      if (gameLanguage?.trim()) {
        execFileSync(
          "/usr/bin/plutil",
          ["-replace", "DMLanguage", "-string", gameLanguage.trim(), plistPath],
          { timeout: 3000 }
        );
        const rawJson = execFileSync(
          "/usr/bin/plutil",
          ["-convert", "json", "-o", "-", plistPath],
          { encoding: "utf8", timeout: 3000 }
        );
        const parsed = JSON.parse(rawJson) as { CFBundleIdentifier?: string };
        if (parsed.CFBundleIdentifier) {
          execFileSync(
            "/usr/bin/defaults",
            [
              "write",
              parsed.CFBundleIdentifier,
              "launcher.DM_LANG",
              gameLanguage.trim(),
            ],
            { timeout: 3000 }
          );
        }
      }
    } catch {
      // non-fatal
    }
  }

  public static async saveRuntimeConfig(
    shop: "switch1" | "switch2",
    objectId: string,
    config: NxGameRuntimeConfig
  ): Promise<NxGameRuntimeConfig> {
    const gameKey = levelKeys.game(shop, objectId);
    let game: Game | null = null;
    let resolvedKey = gameKey;
    try {
      game = (await gamesSublevel.get(gameKey)) ?? null;
    } catch {
      game = null;
    }

    if (!game) {
      const altShop = shop === "switch2" ? "switch1" : "switch2";
      const altKey = levelKeys.game(altShop, objectId);
      try {
        game = (await gamesSublevel.get(altKey)) ?? null;
        if (game) resolvedKey = altKey;
      } catch {
        game = null;
      }
    }

    if (game) {
      await updateGameRecord(resolvedKey, (curr) => ({
        ...curr,
        switchRuntimeConfig: config,
        controllerProfileId: config.controllerProfileId,
        playerProfileIds: config.playerProfileIds,
      }));
    }

    const titleId = (game?.switchTitleId || objectId).toUpperCase();
    const appPath = game?.switchPortedAppPath || game?.executablePath || null;
    const isOot = this.isOotGame(titleId, game?.title);
    const hw = NxPathsService.getHardwareInfo();
    const overlayString = await this.buildRomfsOverlayString(titleId, appPath);

    const envEntries = this.buildEnvEntries(config, {
      titleId,
      appPath,
      isOot,
      supports120Hz: hw.supports120Hz,
      overlayString,
    });

    // 1. Write env.txt to AppSupport/<TID> (canonical macOS AppSupport, configured, and default AppSupport)
    const appSupportDirs = Array.from(
      new Set([
        this.getCanonicalMacNxNativeDataDir(),
        await NxPathsService.getAppSupportDirectory(),
        NxPathsService.getDefaultAppSupportDirectory(),
      ])
    );

    for (const baseDir of appSupportDirs) {
      for (const tidVariant of new Set([titleId, titleId.toLowerCase()])) {
        const dir = path.join(baseDir, tidVariant);
        fs.mkdirSync(dir, { recursive: true });
        const envFile = path.join(dir, "env.txt");
        const existing = fs.existsSync(envFile)
          ? fs.readFileSync(envFile, "utf8")
          : null;
        fs.writeFileSync(
          envFile,
          this.mergeEnvFileText(existing, envEntries, isOot),
          "utf8"
        );
      }
    }

    // 2. Write env.txt & input_mapping.json & Info.plist into .app bundle if ported
    if (appPath && fs.existsSync(appPath)) {
      const dmDir = path.join(appPath, "Contents", "Resources", "dm");
      if (fs.existsSync(dmDir)) {
        const bundleEnv = path.join(dmDir, "env.txt");
        const existing = fs.existsSync(bundleEnv)
          ? fs.readFileSync(bundleEnv, "utf8")
          : null;
        fs.writeFileSync(
          bundleEnv,
          this.mergeEnvFileText(existing, envEntries, isOot),
          "utf8"
        );
      }

      await ControllerProfileService.exportMappingForApp(appPath, {
        enableGamepadProfile: config.enableGamepadProfile,
        controllerProfileId: config.controllerProfileId,
        playerProfileIds: config.playerProfileIds,
      });

      this.syncAppInfoPlist(
        appPath,
        config.enableGameMode,
        config.gameLanguage
      );
    }

    return config;
  }
}
