import fs from "node:fs";
import path from "node:path";
import axios from "axios";
import type { GameModActionResult, GameModItem, GameShop } from "@types";
import { logger } from "../logger";
import { GameModsServiceLayer1 } from "./game-mods-service-parts/game-mods-service-layer-1";
import { execFileAsync, sanitizeFolderName } from "./game-mods-service-parts/game-mods-service-shared";
export * from "./game-mods-service-parts/game-mods-service-shared";

export class GameModsService extends GameModsServiceLayer1 {
  public static async installMod(
    shop: GameShop,
    objectId: string,
    mod: GameModItem
  ): Promise<GameModActionResult> {
    const modsRoot = await this.resolveModsRoot(shop, objectId);
    if (!modsRoot) {
      return {
        ok: false,
        error: "Não foi possível determinar o diretório de mods para este jogo.",
      };
    }

    try {
      let downloadUrl = mod.downloadUrl ?? null;
      let fileName = mod.fileName ?? `${sanitizeFolderName(mod.name)}.zip`;

      if (!downloadUrl && mod.source === "gamebanana") {
        const resolved = await this.resolveGameBananaDownload(mod.id);
        if (!resolved) {
          return {
            ok: false,
            error: "Nenhum arquivo de download direto encontrado para este mod.",
          };
        }
        downloadUrl = resolved.downloadUrl;
        fileName = resolved.fileName;
      }

      if (!downloadUrl) {
        return {
          ok: false,
          error: "URL de download indisponível para este mod.",
        };
      }

      const modDir = path.join(modsRoot, sanitizeFolderName(`${mod.name}_${mod.id}`));
      fs.mkdirSync(modDir, { recursive: true });

      const archivePath = path.join(modDir, sanitizeFolderName(fileName));
      const response = await axios.get<ArrayBuffer>(downloadUrl, {
        responseType: "arraybuffer",
        timeout: 60000,
      });
      fs.writeFileSync(archivePath, Buffer.from(response.data));

      if (archivePath.toLowerCase().endsWith(".zip")) {
        await execFileAsync("unzip", ["-o", archivePath, "-d", modDir]).catch(
          () => {}
        );
        fs.rmSync(archivePath, { force: true });
      }

      const manifest = this.readManifest(modsRoot);
      const nextMods = manifest.mods.filter((m) => m.id !== mod.id);
      nextMods.push({
        id: mod.id,
        source: mod.source,
        name: mod.name,
        author: mod.author,
        summary: mod.summary,
        thumbnailUrl: mod.thumbnailUrl,
        pageUrl: mod.pageUrl,
        version: mod.version,
        category: mod.category,
        enabled: true,
        installPath: modDir,
        installedAt: new Date().toISOString(),
      });
      this.writeManifest(modsRoot, { mods: nextMods });

      return {
        ok: true,
        mod: {
          ...mod,
          installed: true,
          enabled: true,
          installPath: modDir,
        },
      };
    } catch (err) {
      logger.error(`[GameMods] Install failed for ${mod.id}:`, err);
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Falha ao baixar ou instalar o mod.",
      };
    }
  }

  public static async uninstallMod(
    shop: GameShop,
    objectId: string,
    modId: string
  ): Promise<GameModActionResult> {
    const modsRoot = await this.resolveModsRoot(shop, objectId);
    if (!modsRoot) return { ok: false, error: "Diretório de mods não encontrado." };

    const manifest = this.readManifest(modsRoot);
    const target = manifest.mods.find((m) => m.id === modId);
    if (target?.installPath && fs.existsSync(target.installPath)) {
      fs.rmSync(target.installPath, { recursive: true, force: true });
    }
    this.writeManifest(modsRoot, {
      mods: manifest.mods.filter((m) => m.id !== modId),
    });
    return { ok: true };
  }
}
