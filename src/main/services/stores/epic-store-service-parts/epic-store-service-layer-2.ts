import fs from "node:fs";
import path from "node:path";
import type { Game, ShopAssets } from "@types";
import { gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { CrossOverDetector, CrossOverDiscovery, DEFAULT_BOTTLE_NAME } from "@main/services/crossover";
import { WindowManager } from "@main/services/window-manager";
import { runLegendary } from "../legendary-cli";
import { EpicStoreServiceImplLayer1 } from "./epic-store-service-layer-1";
import { pickKeyImage, isPlayableEpicItem } from "./epic-store-service-shared";
import type { LegendaryGameItem } from "./epic-store-service-shared";

export class EpicStoreServiceImplLayer2 extends EpicStoreServiceImplLayer1 {
  public async syncLibrary(): Promise<{ syncedGamesCount: number }> {
    if (this.syncing) {
      return { syncedGamesCount: this.getAccount().syncedGamesCount ?? 0 };
    }

    const account = this.getAccount();
    if (!account.connected || !account.accountId) {
      throw new Error("Epic Games account is not connected");
    }

    this.syncing = true;
    const signal = this.authRequests.signal;
    try {
      const res = await runLegendary([
        "list",
        "--platform",
        "Windows",
        "--json",
        "--force-refresh",
      ]);

      if (res.code !== 0) {
        throw new Error(
          res.stderr.trim() || `legendary list failed with exit ${res.code}`
        );
      }

      const items = JSON.parse(res.stdout) as LegendaryGameItem[];
      const installedMap = this.readInstalledMap();
      const bottlesDir = await CrossOverDetector.getBottlesDirectory().catch(
        () => null
      );

      let count = 0;
      for (const item of items) {
        if (!isPlayableEpicItem(item) || !item.app_name) continue;
        const appName = item.app_name;
        const title = item.metadata?.title || item.app_title || appName;
        const gameKey = levelKeys.game("epic", appName);

        const existingGame = await gamesSublevel.get(gameKey).catch(() => null);
        const existingAssets = await gamesShopAssetsSublevel
          .get(gameKey)
          .catch(() => null);

        const tallCover = pickKeyImage(item.metadata?.keyImages, [
          "DieselGameBoxTall",
          "OfferImageTall",
          "Thumbnail",
          "DieselGameBox",
        ]);
        const heroCover = pickKeyImage(item.metadata?.keyImages, [
          "DieselGameBox",
          "OfferImageWide",
          "DieselStoreFrontWide",
        ]);
        const logoUrl = pickKeyImage(item.metadata?.keyImages, [
          "DieselGameBoxLogo",
        ]);

        let finalCover =
          existingAssets?.coverImageUrl || tallCover || heroCover || "";
        let finalHero =
          existingAssets?.libraryHeroImageUrl || heroCover || tallCover || "";
        let finalLogo = existingAssets?.logoImageUrl || logoUrl || "";
        let finalIcon =
          existingAssets?.iconUrl || tallCover || heroCover || null;

        if (!finalCover) {
          const matched = await CrossOverDiscovery.matchCandidateToSteam({
            title,
            executablePath: "",
            bottleName: DEFAULT_BOTTLE_NAME,
          }).catch(() => null);
          if (matched) {
            const steamAssets =
              await CrossOverDiscovery.fetchOrConstructSteamAssets(
                matched.appId,
                title
              ).catch(() => null);
            if (steamAssets) {
              finalCover =
                steamAssets.coverImageUrl || steamAssets.libraryImageUrl || "";
              finalHero = finalHero || steamAssets.libraryHeroImageUrl || "";
              finalLogo = finalLogo || steamAssets.logoImageUrl || "";
              finalIcon = finalIcon || steamAssets.iconUrl || null;
            }
          }
        }

        const assetsPayload: ShopAssets & { updatedAt: number } = {
          updatedAt: Date.now(),
          objectId: appName,
          shop: "epic",
          title,
          iconUrl: finalIcon,
          libraryHeroImageUrl: finalHero,
          libraryImageUrl: finalCover,
          logoImageUrl: finalLogo,
          logoPosition: null,
          coverImageUrl: finalCover,
          downloadSources: existingAssets?.downloadSources ?? [],
        };
        await gamesShopAssetsSublevel.put(gameKey, assetsPayload);

        let executablePath = existingGame?.executablePath ?? null;
        let installedSizeInBytes = existingGame?.installedSizeInBytes ?? null;
        let macOSCompatibility = existingGame?.macOSCompatibility;

        const installedEntry = installedMap[appName];
        if (installedEntry?.install_path && installedEntry?.executable) {
          const candidateExe = path.join(
            installedEntry.install_path,
            installedEntry.executable.replace(/\\/g, path.sep)
          );
          if (fs.existsSync(candidateExe)) {
            executablePath = candidateExe;
            installedSizeInBytes =
              installedEntry.install_size ?? installedSizeInBytes;
            if (process.platform === "darwin" && !macOSCompatibility) {
              const bottle =
                (bottlesDir &&
                  CrossOverDetector.detectBottleFromPath(candidateExe)) ||
                DEFAULT_BOTTLE_NAME;
              macOSCompatibility = {
                bottleName: bottle,
                graphicsBackend: "d3dmetal",
                syncMode: "msync",
              };
            }
          }
        }

        const gameRecord: Game = {
          ...(existingGame ?? {}),
          title,
          objectId: appName,
          shop: "epic",
          remoteId: existingGame?.remoteId ?? null,
          source: "epic",
          hasActiveEpicImport: true,
          isDeleted: false,
          iconUrl: finalIcon || existingGame?.iconUrl || null,
          libraryHeroImageUrl:
            finalHero || existingGame?.libraryHeroImageUrl || null,
          logoImageUrl: finalLogo || existingGame?.logoImageUrl || null,
          playTimeInMilliseconds: existingGame?.playTimeInMilliseconds ?? 0,
          epicPlayTimeInMilliseconds:
            existingGame?.epicPlayTimeInMilliseconds ?? 0,
          lastTimePlayed: existingGame?.lastTimePlayed ?? null,
          addedToLibraryAt: existingGame?.addedToLibraryAt ?? new Date(),
          executablePath,
          executablePathUpdatedAt: executablePath
            ? (existingGame?.executablePathUpdatedAt ?? new Date())
            : null,
          installedSizeInBytes,
          launchOptions: existingGame?.launchOptions ?? null,
          favorite: existingGame?.favorite ?? false,
          automaticCloudSync: existingGame?.automaticCloudSync ?? false,
          hasManuallyUpdatedPlaytime:
            existingGame?.hasManuallyUpdatedPlaytime ?? false,
          macOSCompatibility,
        };

        await gamesSublevel.put(gameKey, gameRecord);
        count++;
      }

      if (signal.aborted || this.readLegendaryUser()?.account_id !== account.accountId) {
        throw new Error("Epic Games account changed during library sync");
      }
      this.storage.setEpic({
        accountId: account.accountId,
        displayName: account.displayName || account.accountId,
        lastSyncAt: new Date().toISOString(),
        syncedGamesCount: count,
      });

      WindowManager.sendToAppWindows("on-library-batch-complete");
      WindowManager.sendToAppWindows("on-store-accounts-updated");
      return { syncedGamesCount: count };
    } finally {
      this.syncing = false;
    }
  }
}
