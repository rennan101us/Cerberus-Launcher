import path from "node:path";
import { gamesShopAssetsSublevel, levelKeys } from "@main/level";
import { logger } from "@main/services/logger";
import { scoreSwitchTitleMatch } from "../../nxnative/nx-core-parsers";
import { GameExecutables } from "@main/services/game-executables";
import { getGameAssets } from "@main/events/catalogue/get-game-assets";
import { HydraApi } from "@main/services/hydra-api";
import type { GameShop, ShopAssets } from "@types";
import { CrossOverDiscoveryLayer1 } from "./crossover-discovery-layer-1";
import type { BottleGameCandidate } from "./crossover-discovery-shared";

const GENERIC_EXECUTABLE_NAMES = new Set([
  "game.exe",
  "launcher.exe",
  "start.exe",
  "play.exe",
  "client.exe",
  "main.exe",
  "app.exe",
  "run.exe",
  "shadps4.exe",
  "eboot.bin",
]);

const NON_STEAM_EXCLUSIVE_PATTERNS = [/\bbloodborne\b/i];

export class CrossOverDiscoveryLayer2 extends CrossOverDiscoveryLayer1 {
  public static async matchCandidateToSteam(
    candidate: BottleGameCandidate
  ): Promise<{
    appId: string;
    title: string;
    iconUrl: string | null;
  } | null> {
    const fileName = path.basename(candidate.executablePath).toLowerCase();
    const combinedIdentity = `${candidate.title} ${candidate.executablePath} ${candidate.bottleName}`;

    // Never hijack known non-Steam console ports/recompilations (e.g., Bloodborne) into unrelated Steam IDs
    if (NON_STEAM_EXCLUSIVE_PATTERNS.some((re) => re.test(combinedIdentity))) {
      return null;
    }

    // 1. Check loaded executables catalogue (skip generic executable names that collide across games)
    if (!GENERIC_EXECUTABLE_NAMES.has(fileName)) {
      for (const objectId of GameExecutables.getAllObjectIds()) {
        const executables = GameExecutables.getExecutablesForGame(objectId);
        if (executables?.some((e) => e.exe.toLowerCase() === fileName)) {
          return { appId: objectId, title: candidate.title, iconUrl: null };
        }
      }
    }

    // 2. Query catalogue suggestions by title and parent folder variants
    const searchTerms: string[] = [];

    const cleanTitle = this.cleanCandidateTitle(candidate.title);
    if (cleanTitle) searchTerms.push(cleanTitle);

    if (candidate.executablePath) {
      let dirName = path.basename(path.dirname(candidate.executablePath));
      if (
        ["bin", "x64", "win64", "shipping", "retail", "win32", "game"].includes(
          dirName.toLowerCase()
        )
      ) {
        dirName = path.basename(
          path.dirname(path.dirname(candidate.executablePath))
        );
      }
      const cleanDir = this.cleanCandidateTitle(dirName);
      if (cleanDir && !searchTerms.includes(cleanDir)) {
        searchTerms.push(cleanDir);
      }

      const baseNoExt = path.basename(
        candidate.executablePath,
        path.extname(candidate.executablePath)
      );
      const cleanBase = this.cleanCandidateTitle(baseNoExt);
      if (cleanBase && !searchTerms.includes(cleanBase)) {
        searchTerms.push(cleanBase);
      }
    }

    for (const term of searchTerms) {
      try {
        const suggestions = await HydraApi.get<
          {
            title: string;
            objectId: string;
            shop: GameShop;
            iconUrl: string | null;
          }[]
        >(
          "/catalogue/search/suggestions",
          {
            query: term,
            limit: 3,
            shop: "steam",
          },
          {
            needsAuth: false,
          }
        );

        if (suggestions && suggestions.length > 0) {
          for (const top of suggestions) {
            if (
              top.objectId &&
              top.shop === "steam" &&
              scoreSwitchTitleMatch(term, top.title) >= 0.8
            ) {
              return {
                appId: top.objectId,
                title: top.title,
                iconUrl: top.iconUrl,
              };
            }
          }
        }
      } catch (error) {
        logger.warn(
          `[CrossOverDiscovery] Search suggestion failed for '${term}'`,
          error
        );
      }
    }

    // 3. Fallback: Steam storesearch public API
    for (const term of searchTerms) {
      try {
        const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
          term
        )}&l=english&cc=US`;
        const res = await fetch(url, {
          headers: { "User-Agent": "Hydra/3.0" },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            items?: { id: number; name: string }[];
          };
          if (data?.items && data.items.length > 0) {
            for (const first of data.items) {
              if (scoreSwitchTitleMatch(term, first.name) >= 0.8) {
                return {
                  appId: String(first.id),
                  title: first.name,
                  iconUrl: null,
                };
              }
            }
          }
        }
      } catch {
        // ignore fallback errors
      }
    }

    return null;
  }

  public static async fetchOrConstructSteamAssets(
    appId: string,
    fallbackTitle?: string
  ): Promise<ShopAssets & { updatedAt: number }> {
    const cached = await gamesShopAssetsSublevel
      .get(levelKeys.game("steam", appId))
      .catch(() => null);

    if (cached?.libraryImageUrl || cached?.coverImageUrl) {
      return {
        ...cached,
        coverImageUrl: cached.coverImageUrl || cached.libraryImageUrl || "",
        libraryImageUrl: cached.libraryImageUrl || cached.coverImageUrl || "",
      };
    }

    const fetched = await getGameAssets(appId, "steam", {
      forceFresh: true,
    }).catch(() => null);

    if (fetched && (fetched.libraryImageUrl || fetched.coverImageUrl)) {
      const result: ShopAssets & { updatedAt: number } = {
        ...fetched,
        coverImageUrl: fetched.coverImageUrl || fetched.libraryImageUrl || "",
        libraryImageUrl: fetched.libraryImageUrl || fetched.coverImageUrl || "",
        updatedAt: Date.now(),
      };
      await gamesShopAssetsSublevel.put(levelKeys.game("steam", appId), result);
      return result;
    }

    // Direct Steam CDN fallback
    const libraryImageUrl = `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900_2x.jpg`;
    const libraryHeroImageUrl = `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero.jpg`;
    const logoImageUrl = `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/logo.png`;
    const iconUrl = `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;

    const syntheticAssets: ShopAssets & { updatedAt: number } = {
      objectId: appId,
      shop: "steam",
      title: fallbackTitle ?? `Steam App ${appId}`,
      iconUrl,
      libraryHeroImageUrl,
      libraryImageUrl,
      logoImageUrl,
      logoPosition: null,
      coverImageUrl: libraryImageUrl,
      downloadSources: [],
      updatedAt: Date.now(),
    };

    await gamesShopAssetsSublevel.put(
      levelKeys.game("steam", appId),
      syntheticAssets
    );
    return syntheticAssets;
  }
}
