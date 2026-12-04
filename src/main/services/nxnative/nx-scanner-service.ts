import fs from "node:fs";
import path from "node:path";
import type {
  Download,
  Game,
  NxPortedGame,
  NxRomFileItem,
  NxRomGame,
  SwitchGeneration,
  UserPreferences,
} from "@types";
import { Downloader } from "@shared";
import {
  db,
  downloadsSublevel,
  gamesShopAssetsSublevel,
  gamesSublevel,
  levelKeys,
} from "@main/level";
import { updateGameRecord } from "@main/services/game-record-updater";
import { WindowManager } from "@main/services/window-manager";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxArtworkService, type ArtworkQuery } from "./nx-artwork-service";
import { NxCompatibilityService } from "./nx-compatibility-service";
import { baseApplicationTitleId } from "./nx-core-parsers";
import { NxPathsService } from "./nx-paths";
import { NxScannerServiceLayer4 } from "./scanner/nx-scanner-layer-4";
import { ACTIVE_OR_USER_DOWNLOAD_STATES } from "./scanner/nx-scanner-shared";
import type { UnifiedSwitchGameBucket } from "./scanner/nx-scanner-shared";
export * from "./scanner/nx-scanner-shared";

export class NxScannerService extends NxScannerServiceLayer4 {
  public static async scanAndSyncToLibrary(): Promise<{
    roms: NxRomGame[];
    ported: NxPortedGame[];
    syncedCount: number;
  }> {
    let prefs: UserPreferences | null = null;
    try {
      prefs = (await db.get<string, UserPreferences>(
        levelKeys.userPreferences,
        { valueEncoding: "json" }
      )) as UserPreferences;
    } catch {
      prefs = null;
    }

    const switch1Folders = [...(prefs?.switch1RomFolders || [])];
    const switch2Folders = [...(prefs?.switch2RomFolders || [])];

    if (prefs?.downloadsPath) {
      const dp = prefs.downloadsPath.trim();
      const s1Down = path.join(dp, "Switch 1");
      const s2Down = path.join(dp, "Switch 2");
      if (fs.existsSync(s1Down) && !switch1Folders.includes(s1Down)) {
        switch1Folders.push(s1Down);
      }
      if (fs.existsSync(s2Down) && !switch2Folders.includes(s2Down)) {
        switch2Folders.push(s2Down);
      }
      if (fs.existsSync(dp) && !switch1Folders.includes(dp)) {
        switch1Folders.push(dp);
      }
    }

    const outputDir = await NxPathsService.getOutputDirectory();

    const defaultNintendoRoot = "/Volumes/Nintendo/Games";
    if (fs.existsSync(defaultNintendoRoot)) {
      const s1Default = path.join(defaultNintendoRoot, "Switch 1");
      if (fs.existsSync(s1Default) && !switch1Folders.includes(s1Default)) {
        switch1Folders.push(s1Default);
      }
      if (!switch1Folders.includes(defaultNintendoRoot)) {
        switch1Folders.push(defaultNintendoRoot);
      }
      if (!switch2Folders.includes(defaultNintendoRoot)) {
        switch2Folders.push(defaultNintendoRoot);
      }
    }

    const s1Items: NxRomFileItem[] = [];
    for (const dir of switch1Folders) {
      s1Items.push(...this.scanRomDirectory(dir, "switch1"));
    }
    const s2Items: NxRomFileItem[] = [];
    for (const dir of switch2Folders) {
      s2Items.push(...this.scanRomDirectory(dir, "switch2"));
    }

    const outputDirs = new Set<string>();
    if (outputDir && fs.existsSync(outputDir)) outputDirs.add(outputDir);
    const defaultPorts = NxPathsService.getDefaultOutputDirectory();
    if (defaultPorts && fs.existsSync(defaultPorts))
      outputDirs.add(defaultPorts);

    const scanPortedPromises: Promise<NxPortedGame[]>[] = [];
    for (const dir of outputDirs) {
      scanPortedPromises.push(this.scanPortedOutputDirectory(dir));
    }

    const [s1Roms, s2Roms, ...portedBatches] = await Promise.all([
      this.groupRomFiles(s1Items, "switch1"),
      this.groupRomFiles(s2Items, "switch2"),
      ...scanPortedPromises,
    ]);

    const seenPortPaths = new Set<string>();
    const portedGames: NxPortedGame[] = [];
    for (const batch of portedBatches) {
      for (const item of batch) {
        const itemKey = `${item.platform}:${item.titleId || item.name}:${item.appPath}`;
        if (!seenPortPaths.has(itemKey)) {
          seenPortPaths.add(itemKey);
          portedGames.push(item);
        }
      }
    }

    const allRoms = [...s1Roms, ...s2Roms];
    this.cachedRomGames = allRoms;
    this.cachedPortedGames = portedGames;

    const buckets: UnifiedSwitchGameBucket[] = [];

    // 1. Seed buckets from ROMs (unported or already ported)
    for (const rom of allRoms) {
      const normalizedTid = rom.titleId
        ? (baseApplicationTitleId(rom.titleId) ?? rom.titleId.toUpperCase())
        : null;
      const existingBucket = this.matchPortedArtifact(buckets, {
        titleId: normalizedTid,
        name: rom.name,
      });
      if (existingBucket) {
        if (!existingBucket.rom) existingBucket.rom = rom;
        continue;
      }

      const objectId = normalizedTid || rom.id;
      const shop: SwitchGeneration =
        normalizedTid?.startsWith("0400") || rom.generation === "switch2"
          ? "switch2"
          : "switch1";
      buckets.push({
        key: levelKeys.game(shop, objectId),
        shop,
        objectId,
        titleId: normalizedTid,
        title: rom.name,
        rom,
        macApp: null,
        iosIpa: null,
        androidApk: null,
      });
    }

    // 2. Attach .app, .ipa, and .apk artifacts into unified per-game buckets
    for (const ported of portedGames) {
      const normTid = ported.titleId
        ? (baseApplicationTitleId(ported.titleId) ??
          ported.titleId.toUpperCase())
        : null;
      let bucket = this.matchPortedArtifact(buckets, {
        titleId: normTid,
        name: ported.name,
      });

      if (!bucket) {
        const shop: SwitchGeneration =
          normTid?.startsWith("0400") || ported.generation === "switch2"
            ? "switch2"
            : "switch1";
        const objectId =
          normTid ||
          `port_${NxCompatibilityService.strictAlphaNum(ported.name)}`;
        bucket = {
          key: levelKeys.game(shop, objectId),
          shop,
          objectId,
          titleId: normTid,
          title: ported.name,
          rom: null,
          macApp: null,
          iosIpa: null,
          androidApk: null,
        };
        buckets.push(bucket);
      }

      if (ported.platform === "macApp") {
        if (
          !bucket.macApp ||
          ported.modificationDate > bucket.macApp.modificationDate
        ) {
          bucket.macApp = ported;
        }
        if (ported.name) bucket.title = ported.name;
      } else if (ported.platform === "ios") {
        if (
          !bucket.iosIpa ||
          ported.modificationDate > bucket.iosIpa.modificationDate
        ) {
          bucket.iosIpa = ported;
        }
      } else if (ported.platform === "android") {
        if (
          !bucket.androidApk ||
          ported.modificationDate > bucket.androidApk.modificationDate
        ) {
          bucket.androidApk = ported;
        }
      }

      if (!bucket.titleId && normTid) {
        bucket.titleId = normTid;
      }
    }

    const syncedGameKeys = new Set<string>();
    const artworkQueries: ArtworkQuery[] = [];
    let syncedCount = 0;

    for (const bucket of buckets) {
      const {
        shop,
        objectId,
        titleId,
        title,
        rom,
        macApp,
        iosIpa,
        androidApk,
      } = bucket;
      const gameKey = levelKeys.game(shop, objectId);
      syncedGameKeys.add(gameKey);

      const canonicalTitle = await NxCompatibilityService.resolveCanonicalTitle(
        titleId,
        macApp?.name || title
      );

      const artworkQuery: ArtworkQuery = {
        titleId,
        title: canonicalTitle,
        switchPortedAppPath: macApp?.appPath ?? null,
        switchPortedIpaPath: iosIpa?.appPath ?? null,
        objectId,
      };
      artworkQueries.push(artworkQuery);

      const [coverUrl, heroUrl] = await Promise.all([
        NxArtworkService.resolveCoverForGame(artworkQuery),
        NxArtworkService.resolveHeroForGame(artworkQuery),
      ]);

      let existing: Game | null = null;
      try {
        existing = (await gamesSublevel.get(gameKey)) ?? null;
      } catch {
        existing = null;
      }

      const executablePath = macApp?.appPath ?? null;
      const installedSizeInBytes = macApp ? macApp.sizeBytes : null;
      const installerSizeInBytes = rom ? rom.totalSizeBytes : null;

      if (existing) {
        await updateGameRecord(gameKey, (current) => ({
          ...current,
          title: canonicalTitle || current.title,
          isDeleted: false,
          platform:
            shop === "switch2" ? "Nintendo Switch 2" : "Nintendo Switch",
          switchTitleId: titleId || current.switchTitleId || null,
          switchGeneration: shop,
          switchRomPath: rom ? rom.folderPath : null,
          switchPortedAppPath: macApp?.appPath ?? null,
          switchPortedIpaPath: iosIpa?.appPath ?? null,
          switchPortedApkPath: androidApk?.appPath ?? null,
          executablePath,
          romSizeBytes: rom?.totalSizeBytes,
          installerSizeInBytes,
          installedSizeInBytes,
          catalogueGame: undefined,
          macOSCompatibility: undefined,
          logoImageUrl: null,
          iconUrl: coverUrl ?? current.iconUrl,
          libraryHeroImageUrl:
            heroUrl ?? coverUrl ?? current.libraryHeroImageUrl,
        }));
      } else {
        const addedAt = macApp ? new Date(macApp.modificationDate) : new Date();
        const newGame: Game = {
          title: canonicalTitle,
          iconUrl: coverUrl,
          libraryHeroImageUrl: heroUrl ?? coverUrl,
          logoImageUrl: null,
          playTimeInMilliseconds: 0,
          lastTimePlayed: null,
          addedToLibraryAt: addedAt,
          objectId,
          shop,
          remoteId: null,
          isDeleted: false,
          platform:
            shop === "switch2" ? "Nintendo Switch 2" : "Nintendo Switch",
          executablePath,
          romSizeBytes: rom?.totalSizeBytes,
          installerSizeInBytes,
          installedSizeInBytes,
          switchTitleId: titleId,
          switchGeneration: shop,
          switchRomPath: rom ? rom.folderPath : null,
          switchPortedAppPath: macApp?.appPath ?? null,
          switchPortedIpaPath: iosIpa?.appPath ?? null,
          switchPortedApkPath: androidApk?.appPath ?? null,
        };
        await gamesSublevel.put(gameKey, newGame);
      }

      if (coverUrl || heroUrl) {
        await gamesShopAssetsSublevel.put(gameKey, {
          objectId,
          shop,
          title: canonicalTitle,
          iconUrl: coverUrl,
          libraryHeroImageUrl: heroUrl ?? coverUrl,
          libraryImageUrl: coverUrl ?? heroUrl,
          logoImageUrl: null,
          logoPosition: null,
          coverImageUrl: coverUrl ?? heroUrl,
          downloadSources: [],
          updatedAt: Date.now(),
        });
      }

      await this.syncUnportedDownloadRecord(
        gameKey,
        shop,
        objectId,
        rom,
        macApp
      );
      syncedCount++;
    }

    // 3. Stale cleanup for removed local Switch ROMs / ports
    try {
      for await (const [key, game] of gamesSublevel.iterator()) {
        if (game.shop !== "switch1" && game.shop !== "switch2") continue;
        if (syncedGameKeys.has(key)) continue;

        const hasLocalOrigin = Boolean(
          game.switchRomPath ||
            game.switchPortedAppPath ||
            game.switchPortedIpaPath ||
            game.switchPortedApkPath
        );
        if (!hasLocalOrigin) continue;

        const anyPathStillExists = [
          game.switchRomPath,
          game.switchPortedAppPath,
          game.switchPortedIpaPath,
          game.switchPortedApkPath,
        ].some((p) => Boolean(p && fs.existsSync(p)));
        if (anyPathStillExists) continue;

        let dl: Download | undefined;
        try {
          dl = await downloadsSublevel.get(key);
        } catch {
          dl = undefined;
        }
        if (
          dl &&
          (dl.queued ||
            dl.extracting ||
            ACTIVE_OR_USER_DOWNLOAD_STATES.has(dl.status ?? ""))
        ) {
          continue;
        }

        if (
          !game.isDeleted ||
          game.executablePath ||
          game.installedSizeInBytes != null
        ) {
          await updateGameRecord(key, (current) => ({
            ...current,
            isDeleted: true,
            executablePath: null,
            installedSizeInBytes: null,
            installerSizeInBytes: null,
            switchRomPath: null,
            switchPortedAppPath: null,
            switchPortedIpaPath: null,
            switchPortedApkPath: null,
          }));
        }
        if (
          dl?.status === "complete" &&
          dl.downloader === Downloader.DirectHttp
        ) {
          await downloadsSublevel.del(key).catch(() => {});
        }
      }
    } catch {
      // Non-fatal stale cleanup error
    }

    if (artworkQueries.length > 0) {
      void NxArtworkService.ensureCoversForGames(artworkQueries, 4).catch(
        () => {}
      );
    }

    AppLogHub.info(
      "nxnative",
      `Scanner sincronizou biblioteca: ${allRoms.length} ROMs detectadas, ${portedGames.length} builds (.app/.ipa/.apk) em ${outputDir}.`
    );

    try {
      WindowManager.sendToAppWindows("on-nx-library-updated", {
        romsCount: allRoms.length,
        portedCount: portedGames.length,
      });
      WindowManager.sendDownloadsUpdated();
    } catch {
      // ignore if window not open yet
    }

    return { roms: allRoms, ported: portedGames, syncedCount };
  }
}
