import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import axios from "axios";
import type { GameModItem, GameModsSearchResult, GameShop } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { logger } from "../../logger";
import { sanitizeFolderName } from "./game-mods-service-shared";
import type { InstalledModsManifest } from "./game-mods-service-shared";

export class GameModsServiceLayer1 {
  protected static async resolveModsRoot(
    shop: GameShop,
    objectId: string
  ): Promise<string | null> {
    const game = await gamesSublevel
      .get(levelKeys.game(shop, objectId))
      .catch(() => undefined);

    if (shop === "switch1" || shop === "switch2") {
      const titleId = (game?.switchTitleId || objectId).toUpperCase();
      return path.join(
        os.homedir(),
        "Library",
        "Application Support",
        "NxNative",
        titleId,
        "mods"
      );
    }

    if (game?.executablePath && fs.existsSync(game.executablePath)) {
      const baseDir = game.executablePath.endsWith(".app")
        ? path.dirname(game.executablePath)
        : path.dirname(game.executablePath);
      return path.join(baseDir, "CerberusMods");
    }

    return path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "Cerberus",
      "Mods",
      `${shop}_${sanitizeFolderName(objectId)}`
    );
  }

  protected static readManifest(modsRoot: string): InstalledModsManifest {
    const manifestPath = path.join(modsRoot, "cerberus-mods-manifest.json");
    if (!fs.existsSync(manifestPath)) return { mods: [] };
    try {
      const parsed = JSON.parse(
        fs.readFileSync(manifestPath, "utf8")
      ) as InstalledModsManifest;
      return Array.isArray(parsed?.mods) ? parsed : { mods: [] };
    } catch {
      return { mods: [] };
    }
  }

  protected static writeManifest(
    modsRoot: string,
    manifest: InstalledModsManifest
  ): void {
    fs.mkdirSync(modsRoot, { recursive: true });
    fs.writeFileSync(
      path.join(modsRoot, "cerberus-mods-manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf8"
    );
  }

  protected static async searchGameBanana(
    gameTitle: string
  ): Promise<GameModItem[]> {
    const cleanTitle = gameTitle.trim();
    if (!cleanTitle) return [];

    try {
      const gameSearch = await axios.get(
        "https://gamebanana.com/apiv11/Util/Game/NameMatch",
        {
          params: { _sName: cleanTitle, _nPerpage: 3 },
          timeout: 8000,
        }
      );
      const games = Array.isArray(gameSearch.data?._aRecords)
        ? gameSearch.data._aRecords
        : Array.isArray(gameSearch.data)
          ? gameSearch.data
          : [];
      const matchedGame = games[0];
      const gameId = matchedGame?._idRow;
      if (!gameId) return [];

      const modsRes = await axios.get(
        `https://gamebanana.com/apiv11/Game/${gameId}/Subfeed`,
        {
          params: { _nPage: 1, _nPerpage: 18, _sSort: "default" },
          timeout: 8000,
        }
      );
      const records = Array.isArray(modsRes.data?._aRecords)
        ? modsRes.data._aRecords
        : [];

      const items: GameModItem[] = [];
      for (const rec of records) {
        if (!rec?._idRow || !rec?._sName) continue;
        if (rec._sModelName && rec._sModelName !== "Mod") continue;

        const previewImg = rec._aPreviewMedia?._aImages?.[0];
        const thumbnailUrl =
          previewImg?._sBaseUrl && previewImg?._sFile220
            ? `${previewImg._sBaseUrl}/${previewImg._sFile220}`
            : previewImg?._sBaseUrl && previewImg?._sFile
              ? `${previewImg._sBaseUrl}/${previewImg._sFile}`
              : null;

        items.push({
          id: `gb_${rec._idRow}`,
          source: "gamebanana",
          name: String(rec._sName),
          author: String(rec._aSubmitter?._sName || "Comunidade"),
          summary: String(
            rec._sInitialVisibility === "show"
              ? rec._sName
              : rec._sCategoryName || "Mod compatível via GameBanana"
          ),
          thumbnailUrl,
          pageUrl: String(
            rec._sProfileUrl || `https://gamebanana.com/mods/${rec._idRow}`
          ),
          downloadUrl: null,
          fileName: null,
          fileSizeBytes: null,
          version: rec._sVersion ? String(rec._sVersion) : null,
          category: rec._aRootCategory?._sName
            ? String(rec._aRootCategory._sName)
            : null,
          downloadsCount:
            typeof rec._nDownloadCount === "number"
              ? rec._nDownloadCount
              : null,
          installed: false,
          enabled: false,
        });
      }
      return items;
    } catch (err) {
      logger.warn(`[GameMods] GameBanana search failed for "${gameTitle}":`, err);
      return [];
    }
  }

  protected static async resolveGameBananaDownload(
    rawId: string
  ): Promise<{ downloadUrl: string; fileName: string } | null> {
    const numericId = rawId.replace(/^gb_/, "");
    const res = await axios.get(
      `https://gamebanana.com/apiv11/Mod/${numericId}/DownloadPage`,
      { timeout: 8000 }
    );
    const files = Array.isArray(res.data?._aFiles) ? res.data._aFiles : [];
    const primary = files[0];
    if (!primary?._sDownloadUrl) return null;
    return {
      downloadUrl: String(primary._sDownloadUrl),
      fileName: String(primary._sFile || `mod_${numericId}.zip`),
    };
  }

  public static async searchCompatibleMods(
    shop: GameShop,
    objectId: string,
    gameTitle: string
  ): Promise<GameModsSearchResult> {
    const modsRoot = await this.resolveModsRoot(shop, objectId);
    const manifest = modsRoot ? this.readManifest(modsRoot) : { mods: [] };
    const installedById = new Map(manifest.mods.map((m) => [m.id, m]));

    const remoteMods = await this.searchGameBanana(gameTitle);
    const merged: GameModItem[] = remoteMods.map((mod) => {
      const existing = installedById.get(mod.id);
      if (!existing) return mod;
      return {
        ...mod,
        installed: true,
        enabled: existing.enabled,
        installPath: existing.installPath,
      };
    });

    for (const entry of manifest.mods) {
      if (!merged.some((m) => m.id === entry.id)) {
        merged.unshift({
          id: entry.id,
          source: entry.source,
          name: entry.name,
          author: entry.author,
          summary: entry.summary,
          thumbnailUrl: entry.thumbnailUrl,
          pageUrl: entry.pageUrl,
          version: entry.version,
          category: entry.category,
          installed: true,
          enabled: entry.enabled,
          installPath: entry.installPath,
        });
      }
    }

    return {
      shop,
      objectId,
      mods: merged,
      installRoot: modsRoot,
    };
  }
}
