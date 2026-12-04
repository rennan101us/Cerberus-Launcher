import { gamesSublevel, gamesShopAssetsSublevel, levelKeys } from "@main/level";
import { logger } from "@main/services/logger";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover-detector";
import { WindowManager } from "@main/services/window-manager";
import type { Game } from "@types";
import { CrossOverDiscoveryLayer2 } from "./crossover-discovery-layer-2";
import type { BottleGameCandidate } from "./crossover-discovery-shared";

export class CrossOverDiscoveryLayer3 extends CrossOverDiscoveryLayer2 {
  public static async enrichLibraryArtwork(): Promise<number> {
    try {
      const allEntries = await gamesSublevel.iterator().all();
      let enrichedCount = 0;

      for (const [key, game] of allEntries) {
        if (game.isDeleted) continue;
        if (
          game.shop === "switch1" ||
          game.shop === "switch2" ||
          game.shop === "launchbox" ||
          game.shop === "epic"
        ) {
          continue;
        }
        const lowerExe = (game.executablePath || "").toLowerCase();
        if (
          lowerExe.endsWith(".app") ||
          lowerExe.endsWith(".ipa") ||
          lowerExe.endsWith(".apk")
        ) {
          continue;
        }

        let needsSave = false;
        let updatedGame: Game = { ...game };

        // Self-heal Bloodborne misidentified as Earth 2150 or another unrelated Steam title
        const pathAndBottle = `${game.executablePath || ""} ${game.macOSCompatibility?.bottleName || ""}`;
        if (
          /\bbloodborne\b/i.test(pathAndBottle) &&
          !/\bbloodborne\b/i.test(game.title || "")
        ) {
          updatedGame = {
            ...updatedGame,
            title: "Bloodborne",
            catalogueGame: undefined,
            iconUrl: null,
            libraryHeroImageUrl: null,
            logoImageUrl: null,
          };
          await gamesShopAssetsSublevel.del(key).catch(() => {});
          await gamesSublevel.put(key, updatedGame);
          enrichedCount++;
          logger.info(
            `[CrossOverDiscovery] Repaired misidentified Bloodborne entry (was '${game.title}')`
          );
          continue;
        }

        // Ensure macOS compatibility on Mac
        if (process.platform === "darwin" && game.executablePath) {
          const detectedBottle =
            CrossOverDetector.detectBottleFromPath(game.executablePath) ||
            game.macOSCompatibility?.bottleName ||
            DEFAULT_BOTTLE_NAME;
          if (
            !game.macOSCompatibility ||
            game.macOSCompatibility.bottleName !== detectedBottle
          ) {
            updatedGame.macOSCompatibility = {
              bottleName: detectedBottle,
              graphicsBackend: "d3dmetal",
              syncMode: "msync",
              ...game.macOSCompatibility,
            };
            needsSave = true;
          }
        }

        // Check if game already has complete cover art
        const catalogueKey = updatedGame.catalogueGame
          ? levelKeys.game(
              updatedGame.catalogueGame.shop,
              updatedGame.catalogueGame.objectId
            )
          : key;
        const existingAssets = await gamesShopAssetsSublevel
          .get(catalogueKey)
          .catch(() => null);

        const hasCover = Boolean(
          existingAssets?.coverImageUrl ||
            existingAssets?.libraryImageUrl ||
            updatedGame.customCoverImageUrl
        );

        if (!hasCover || !existingAssets?.libraryImageUrl) {
          // Attempt Steam matching
          const candidate: BottleGameCandidate = {
            title: updatedGame.title,
            executablePath: updatedGame.executablePath ?? "",
            bottleName: updatedGame.macOSCompatibility?.bottleName ?? "",
          };

          let appId =
            updatedGame.shop === "steam"
              ? updatedGame.objectId
              : updatedGame.catalogueGame?.objectId;

          if (!appId) {
            const match = await this.matchCandidateToSteam(candidate);
            if (match) {
              appId = match.appId;
            }
          }

          if (appId) {
            const assets = await this.fetchOrConstructSteamAssets(
              appId,
              updatedGame.title
            );

            updatedGame = {
              ...updatedGame,
              title: assets.title || updatedGame.title,
              iconUrl: assets.iconUrl ?? updatedGame.iconUrl,
              logoImageUrl: assets.logoImageUrl ?? updatedGame.logoImageUrl,
              libraryHeroImageUrl:
                assets.libraryHeroImageUrl ?? updatedGame.libraryHeroImageUrl,
              catalogueGame: {
                shop: "steam",
                objectId: appId,
              },
            };

            // Mirror assets to game's key if custom
            await gamesShopAssetsSublevel.put(key, {
              ...assets,
              objectId: updatedGame.objectId,
              shop: updatedGame.shop,
              title: updatedGame.title,
            });

            needsSave = true;
            enrichedCount++;
            logger.info(
              `[CrossOverDiscovery] Enriched artwork for game '${updatedGame.title}' (AppID: ${appId})`
            );
          }
        }

        if (needsSave) {
          await gamesSublevel.put(key, updatedGame);
        }
      }

      if (enrichedCount > 0) {
        WindowManager.sendToAppWindows("on-library-batch-complete");
      }

      return enrichedCount;
    } catch (error) {
      logger.error(
        "[CrossOverDiscovery] Error during artwork enrichment",
        error
      );
      return 0;
    }
  }
}
