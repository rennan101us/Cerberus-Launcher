import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { gamesSublevel, gamesShopAssetsSublevel, levelKeys } from "@main/level";
import { logger } from "@main/services/logger";
import { GameExecutables } from "@main/services/game-executables";
import { getGameAssets } from "@main/events/catalogue/get-game-assets";
import { createGame } from "@main/services/library-sync";
import { WindowManager } from "@main/services/window-manager";
import { LocalNotificationManager } from "@main/services/notifications/local-notifications";
import type { Game, GameShop } from "@types";
import { CrossOverDiscoveryLayer3 } from "./discovery/crossover-discovery-layer-3";
import { matchesLibraryGameTitle } from "./discovery/crossover-discovery-shared";
export * from "./discovery/crossover-discovery-shared";

export class CrossOverDiscovery extends CrossOverDiscoveryLayer3 {
  public static async autoImportBottleGames(): Promise<number> {
    if (process.platform !== "darwin") return 0;

    try {
      const candidates = await this.findBottleGameCandidates();
      if (candidates.length === 0) return 0;

      const existingEntries = await gamesSublevel.iterator().all();

      await GameExecutables.ensureLoaded(true).catch(() => {});

      let addedCount = 0;

      for (const candidate of candidates) {
        const normalized = path.resolve(candidate.executablePath).toLowerCase();
        const existingEntry = existingEntries.find(
          ([_key, g]) =>
            g.executablePath &&
            !g.isDeleted &&
            path.resolve(g.executablePath).toLowerCase() === normalized
        );

        // If it's already a Steam game with assets, ensure bottleName is configured
        if (existingEntry && existingEntry[1].shop === "steam") {
          const [existingKey, existingGame] = existingEntry;
          const assetsKey = levelKeys.game("steam", existingGame.objectId);
          const hasAssets = await gamesShopAssetsSublevel
            .get(assetsKey)
            .then((a) => Boolean(a?.libraryImageUrl || a?.coverImageUrl))
            .catch(() => false);

          if (!hasAssets) {
            await getGameAssets(existingGame.objectId, "steam", {
              forceFresh: true,
            }).catch(() => null);
          }

          if (
            existingGame.macOSCompatibility?.bottleName !== candidate.bottleName
          ) {
            await gamesSublevel.put(existingKey, {
              ...existingGame,
              macOSCompatibility: {
                bottleName: candidate.bottleName,
                graphicsBackend: "d3dmetal",
                syncMode: "msync",
                ...existingGame.macOSCompatibility,
              },
            });
          }
          continue;
        }

        // If no game is bound to this executable yet, try to link to an existing
        // library game with a matching title that has no valid executablePath.
        if (!existingEntry) {
          const unlinkedMatch = existingEntries.find(([_key, g]) => {
            if (g.isDeleted) return false;
            if (g.executablePath && fs.existsSync(g.executablePath)) {
              return false;
            }
            return matchesLibraryGameTitle(candidate.title, g.title);
          });

          if (unlinkedMatch) {
            const [matchedKey, matchedGame] = unlinkedMatch;
            const updatedGame: Game = {
              ...matchedGame,
              executablePath: candidate.executablePath,
              executablePathUpdatedAt: new Date(),
              macOSCompatibility: {
                bottleName: candidate.bottleName,
                graphicsBackend: "d3dmetal",
                syncMode: "msync",
                ...matchedGame.macOSCompatibility,
              },
            };
            await gamesSublevel.put(matchedKey, updatedGame);
            unlinkedMatch[1] = updatedGame;
            addedCount++;
            logger.info(
              `[CrossOverDiscovery] Linked bottle executable to existing library game '${matchedGame.title}': ${candidate.executablePath}`
            );
            continue;
          }
        }

        // Try to match with Steam catalogue
        const match = await this.matchCandidateToSteam(candidate);

        if (match) {
          const assets = await this.fetchOrConstructSteamAssets(
            match.appId,
            match.title
          );

          const gameKey = levelKeys.game("steam", match.appId);
          const existingGame = await gamesSublevel
            .get(gameKey)
            .catch(() => null);

          // If there was an old custom entry for this executable, remove it to avoid duplicates
          if (existingEntry && existingEntry[1].shop === "custom") {
            await gamesSublevel.del(existingEntry[0]).catch(() => {});
            await gamesShopAssetsSublevel.del(existingEntry[0]).catch(() => {});
            logger.info(
              `[CrossOverDiscovery] Replaced custom entry '${existingEntry[1].title}' with official Steam match '${match.title}'`
            );
          }

          const steamGame: Game = {
            ...existingGame,
            title: assets?.title ?? match.title,
            iconUrl: assets?.iconUrl ?? match.iconUrl ?? null,
            libraryHeroImageUrl: assets?.libraryHeroImageUrl ?? null,
            logoImageUrl: assets?.logoImageUrl ?? null,
            objectId: match.appId,
            shop: "steam",
            remoteId: existingGame?.remoteId ?? null,
            isDeleted: false,
            playTimeInMilliseconds:
              existingEntry?.[1]?.playTimeInMilliseconds ??
              existingGame?.playTimeInMilliseconds ??
              0,
            lastTimePlayed:
              existingEntry?.[1]?.lastTimePlayed ??
              existingGame?.lastTimePlayed ??
              null,
            addedToLibraryAt:
              existingEntry?.[1]?.addedToLibraryAt ??
              existingGame?.addedToLibraryAt ??
              new Date(),
            platform: existingGame?.platform ?? null,
            executablePath: candidate.executablePath,
            executablePathUpdatedAt: new Date(),
            launchOptions:
              existingEntry?.[1]?.launchOptions ??
              existingGame?.launchOptions ??
              null,
            controllerProfileId:
              existingEntry?.[1]?.controllerProfileId ??
              existingGame?.controllerProfileId ??
              null,
            playerProfileIds:
              existingEntry?.[1]?.playerProfileIds ??
              existingGame?.playerProfileIds ??
              null,
            macOSCompatibility: {
              bottleName: candidate.bottleName,
              graphicsBackend: "d3dmetal",
              syncMode: "msync",
              ...(existingEntry?.[1]?.macOSCompatibility ?? {}),
              ...(existingGame?.macOSCompatibility ?? {}),
            },
          };

          await gamesSublevel.put(gameKey, steamGame);
          await createGame(steamGame).catch(() => {});
          addedCount++;
          logger.info(
            `[CrossOverDiscovery] Auto-imported Steam game: ${steamGame.title} (AppID: ${match.appId}, Path: ${candidate.executablePath})`
          );
          continue;
        }

        // If already in library as custom, ensure bottleName is saved
        if (existingEntry && existingEntry[1].shop === "custom") {
          const [existingKey, existingGame] = existingEntry;
          if (
            existingGame.macOSCompatibility?.bottleName !== candidate.bottleName
          ) {
            await gamesSublevel.put(existingKey, {
              ...existingGame,
              macOSCompatibility: {
                bottleName: candidate.bottleName,
                graphicsBackend: "d3dmetal",
                syncMode: "msync",
                ...existingGame.macOSCompatibility,
              },
            });
          }
          continue;
        }

        // Otherwise, add as a new Custom Game
        const objectId = crypto.randomUUID();
        const shop: GameShop = "custom";
        const gameKey = levelKeys.game(shop, objectId);

        const customAssets = {
          updatedAt: Date.now(),
          objectId,
          shop,
          title: candidate.title,
          iconUrl: null,
          libraryHeroImageUrl: "",
          libraryImageUrl: "",
          logoImageUrl: "",
          logoPosition: null,
          coverImageUrl: "",
          downloadSources: [],
        };
        await gamesShopAssetsSublevel.put(gameKey, customAssets);

        const customGame: Game = {
          title: candidate.title,
          iconUrl: null,
          logoImageUrl: null,
          libraryHeroImageUrl: null,
          objectId,
          shop,
          remoteId: null,
          isDeleted: false,
          playTimeInMilliseconds: 0,
          lastTimePlayed: null,
          addedToLibraryAt: new Date(),
          executablePath: candidate.executablePath,
          executablePathUpdatedAt: new Date(),
          launchOptions: null,
          favorite: false,
          automaticCloudSync: false,
          hasManuallyUpdatedPlaytime: false,
          macOSCompatibility: {
            bottleName: candidate.bottleName,
            graphicsBackend: "d3dmetal",
            syncMode: "msync",
          },
        };

        await gamesSublevel.put(gameKey, customGame);
        addedCount++;
        logger.info(
          `[CrossOverDiscovery] Auto-imported Custom Game: ${candidate.title} (${candidate.executablePath})`
        );
      }

      // Always run library artwork enrichment to ensure covers are present
      await this.enrichLibraryArtwork().catch((err) => {
        logger.warn(
          "[CrossOverDiscovery] Post-import artwork enrichment warning",
          err
        );
      });

      if (addedCount > 0) {
        logger.info(
          `[CrossOverDiscovery] Total games auto-imported: ${addedCount}`
        );
        WindowManager.sendToAppWindows("on-library-batch-complete");
        await LocalNotificationManager.createNotification(
          "SCAN_GAMES_COMPLETE",
          "BloodWine",
          `${addedCount} jogo(s) encontrados no BloodWine foram adicionados à sua biblioteca!`,
          { url: "/library" }
        ).catch(() => {});
      }

      return addedCount;
    } catch (error) {
      logger.error("[CrossOverDiscovery] Error during auto-import", error);
      return 0;
    }
  }
}
