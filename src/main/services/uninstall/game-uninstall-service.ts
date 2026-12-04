import fs from "node:fs";
import path from "node:path";
import { shell } from "electron";
import type { GameShop, GameUninstallOptions, GameUninstallResult } from "@types";
import { gamesSublevel, downloadsSublevel, levelKeys } from "@main/level";
import { updateGameRecord } from "@main/services/game-record-updater";
import { updateGameExecutablePath } from "@main/helpers/update-executable-path";
import { removeLibraryGame } from "@main/helpers/remove-library-game";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "@main/services/crossover/crossover-detector";
import { CrossOverRunner } from "@main/services/crossover/crossover-runner";
import { WindowManager } from "@main/services/window-manager";
import { AppLogHub } from "@main/services/app-log-hub";
import { logger } from "@main/services/logger";
import { GameUninstallServiceLayer2 } from "./layers/uninstall-layer-2";
import { isSafeRemovableInstallDir, executeSwitchUninstall } from "./layers/uninstall-shared";
export * from "./layers/uninstall-shared";

export class GameUninstallService extends GameUninstallServiceLayer2 {
  public static async uninstallGame(
    shop: GameShop,
    objectId: string,
    options: GameUninstallOptions
  ): Promise<GameUninstallResult> {
    const gameKey = levelKeys.game(shop, objectId);
    const game = await gamesSublevel.get(gameKey).catch(() => null);
    if (!game) {
      return {
        ok: false,
        uninstallerRan: false,
        removedPaths: [],
        warnings: [],
        error: "Jogo não encontrado na biblioteca.",
      };
    }

    const preview = await this.getUninstallPreview(shop, objectId);
    let result: GameUninstallResult;

    if (preview.kind === "switch") {
      result = await executeSwitchUninstall(preview, options);
      AppLogHub.info(
        "nxnative",
        `Desinstalação Switch concluída para "${game.title}" (${result.removedPaths.length} itens removidos).`
      );
    } else {
      const removedPaths: string[] = [];
      const warnings: string[] = [];
      let uninstallerRan = false;

      if (preview.uninstallerPath && fs.existsSync(preview.uninstallerPath)) {
        const runRes = await CrossOverRunner.runCommandAndWait(
          preview.uninstallerPath,
          [],
          {
            bottleName: preview.bottleName || DEFAULT_BOTTLE_NAME,
            timeoutMs: 600_000,
          }
        );
        uninstallerRan = runRes.ok;
        if (!runRes.ok) {
          // Cancelled or failed: do not touch any remaining files.
          return {
            ok: false,
            uninstallerRan: false,
            removedPaths: [],
            warnings: [],
            error: runRes.error
              ? `Desinstalador não concluído (${runRes.error}). Nenhum arquivo foi removido.`
              : "Desinstalador cancelado ou falhou. Nenhum arquivo foi removido.",
          };
        }
      }

      if (
        preview.installPath &&
        fs.existsSync(preview.installPath) &&
        isSafeRemovableInstallDir(preview.installPath)
      ) {
        try {
          if (options.permanentDelete) {
            await fs.promises.rm(preview.installPath, { recursive: true, force: true });
          } else {
            // Move leftovers to the macOS Trash instead of deleting permanently.
            await shell.trashItem(preview.installPath);
          }
          removedPaths.push(preview.installPath);
        } catch (err) {
          warnings.push(
            `Falha ao apagar pasta do jogo (${preview.installPath}): ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      }

      if (preview.bottleName) {
        try {
          const bottlesDir = await CrossOverDetector.getBottlesDirectory();
          const bottleDir = path.join(bottlesDir, preview.bottleName);
          const shortcuts = await this.collectWindowsShortcutPaths(
            bottleDir,
            game.title
          );
          for (const shortcut of shortcuts) {
            await fs.promises.rm(shortcut, { force: true }).catch(() => {});
            removedPaths.push(shortcut);
          }
        } catch {
          // non-fatal shortcut cleanup
        }
      }

      if (options.deleteSaves) {
        for (const savePath of preview.savePaths) {
          if (!fs.existsSync(savePath)) continue;
          try {
            await fs.promises.rm(savePath, { recursive: true, force: true });
            removedPaths.push(savePath);
          } catch (err) {
            warnings.push(
              `Falha ao remover save (${savePath}): ${
                err instanceof Error ? err.message : String(err)
              }`
            );
          }
        }
      }

      AppLogHub.info(
        "crossover",
        `Desinstalação Windows concluída para "${game.title}" (desinstalador: ${uninstallerRan ? "executado" : "n/a"}, removidos: ${removedPaths.length}).`
      );
      logger.info(
        `[GameUninstall] Uninstalled "${game.title}" (${shop}:${objectId}): ${removedPaths.length} removed paths`
      );

      result = {
        ok: true,
        uninstallerRan,
        removedPaths,
        warnings,
      };
    }

    if (options.removeFromLibrary) {
      await removeLibraryGame(shop, objectId);
    } else {
      await updateGameRecord(gameKey, (curr) => {
        const cleared = updateGameExecutablePath(curr, null);
        return {
          ...cleared,
          switchPortedAppPath: undefined,
          installedSizeInBytes: undefined,
          trackingExecutablePaths: undefined,
          trackingExecutablePathsUpdatedAt: null,
        };
      });
      await downloadsSublevel.del(gameKey).catch(() => {});
    }

    WindowManager.sendToAppWindows("on-nx-library-updated", {
      romsCount: 0,
      portedCount: 0,
    });

    return result;
  }
}
