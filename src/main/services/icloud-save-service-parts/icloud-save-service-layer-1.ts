import fs from "node:fs";
import path from "node:path";
import type { GameShop, ICloudGameSaveInfo, ICloudSaveStatus, UserPreferences } from "@types";
import { db, gamesSublevel, levelKeys } from "@main/level";
import { Ludusavi } from "../ludusavi";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover/crossover-detector";
import { NxPathsService } from "../nxnative/nx-paths";
import { logger } from "../logger";
import { isSwitchShop, getMacNativeICloudRoot, getSwitchLocalSaveDir, getICloudDocsRoot, getCerberusICloudRoot, sanitizeSegment, getFolderStats } from "./icloud-save-service-shared";
import type { ICloudSaveMetadata } from "./icloud-save-service-shared";

export class ICloudSaveServiceLayer1 {
  public static getStatus(): ICloudSaveStatus {
    const docsRoot = getICloudDocsRoot();
    const rootPath = getCerberusICloudRoot();

    if (process.platform !== "darwin" || !fs.existsSync(docsRoot)) {
      return {
        available: false,
        rootPath,
        writable: false,
        error: "iCloud Drive não detectado neste Mac.",
      };
    }

    try {
      fs.mkdirSync(rootPath, { recursive: true });
      const probe = path.join(rootPath, `.cerberus-probe-${Date.now()}`);
      fs.writeFileSync(probe, "ok", "utf8");
      fs.unlinkSync(probe);
      return {
        available: true,
        rootPath,
        writable: true,
      };
    } catch (err) {
      return {
        available: true,
        rootPath,
        writable: false,
        error:
          err instanceof Error
            ? err.message
            : "Sem permissão de escrita no iCloud Drive.",
      };
    }
  }

  protected static async resolveEffectiveWinePrefix(
    shop: GameShop,
    objectId: string
  ): Promise<string | null> {
    const game = await gamesSublevel
      .get(levelKeys.game(shop, objectId))
      .catch(() => undefined);
    if (game?.winePrefixPath && fs.existsSync(game.winePrefixPath)) {
      return game.winePrefixPath;
    }

    const prefs = (await db
      .get<string, UserPreferences | null>(levelKeys.userPreferences, {
        valueEncoding: "json",
      })
      .catch(() => null)) as UserPreferences | null;
    if (
      prefs?.defaultWinePrefixPath &&
      fs.existsSync(prefs.defaultWinePrefixPath)
    ) {
      return prefs.defaultWinePrefixPath;
    }

    const bottlesDir = await CrossOverDetector.getBottlesDirectory().catch(
      () => null
    );
    if (!bottlesDir) return null;
    const bottles = await CrossOverDetector.listBottles(bottlesDir).catch(
      () => []
    );
    const headBottleName =
      bottles.find(
        (b) => b.toLowerCase() === DEFAULT_BOTTLE_NAME.toLowerCase()
      ) ?? bottles[0];
    return headBottleName ? path.join(bottlesDir, headBottleName) : null;
  }

  public static async getGameFolder(
    shop: GameShop,
    objectId: string
  ): Promise<string> {
    const game = await gamesSublevel
      .get(levelKeys.game(shop, objectId))
      .catch(() => undefined);

    if (isSwitchShop(shop)) {
      const titleId = (game?.switchTitleId || objectId).toUpperCase();
      return path.join(NxPathsService.getICloudRootDirectory(), titleId, "save");
    }

    const safeTitle = sanitizeSegment(game?.title || objectId).slice(0, 64);
    const folderName = `${safeTitle} [${shop}_${sanitizeSegment(objectId)}]`;
    const root =
      shop === "mac_native"
        ? getMacNativeICloudRoot()
        : getCerberusICloudRoot();
    return path.join(root, folderName);
  }

  protected static readMetadata(folderPath: string): ICloudSaveMetadata | null {
    const metaPath = path.join(folderPath, "cerberus-icloud-meta.json");
    if (!fs.existsSync(metaPath)) return null;
    try {
      return JSON.parse(
        fs.readFileSync(metaPath, "utf8")
      ) as ICloudSaveMetadata;
    } catch {
      return null;
    }
  }

  protected static writeMetadata(
    folderPath: string,
    meta: ICloudSaveMetadata
  ): void {
    fs.mkdirSync(folderPath, { recursive: true });
    fs.writeFileSync(
      path.join(folderPath, "cerberus-icloud-meta.json"),
      JSON.stringify(meta, null, 2),
      "utf8"
    );
  }

  public static async getGameSaveInfo(
    shop: GameShop,
    objectId: string
  ): Promise<ICloudGameSaveInfo> {
    const status = this.getStatus();
    const icloudFolderPath = await this.getGameFolder(shop, objectId);
    const game = await gamesSublevel
      .get(levelKeys.game(shop, objectId))
      .catch(() => undefined);

    if (isSwitchShop(shop)) {
      const titleId = (game?.switchTitleId || objectId).toUpperCase();
      const localSaveDir = getSwitchLocalSaveDir(titleId);
      const metaDir = path.dirname(icloudFolderPath);
      const meta = this.readMetadata(metaDir);
      const backupStats = getFolderStats(icloudFolderPath);
      const localStats = getFolderStats(localSaveDir);
      return {
        available: status.available,
        writable: status.writable,
        icloudBackupExists: backupStats.fileCount > 0,
        icloudFolderPath,
        lastSyncedAt: meta?.lastSyncedAt ?? null,
        backupFileCount: backupStats.fileCount,
        backupTotalBytes: backupStats.totalBytes,
        localFileCount: localStats.fileCount,
        localTotalBytes: localStats.totalBytes,
        localSavePaths: fs.existsSync(localSaveDir) ? [localSaveDir] : [],
        customSavePath: meta?.customSavePath ?? null,
        autoSyncEnabled: game?.automaticCloudSync !== false,
        winePrefixUsed: null,
      };
    }

    const winePrefixUsed =
      shop === "mac_native"
        ? null
        : await this.resolveEffectiveWinePrefix(shop, objectId);

    const meta = this.readMetadata(icloudFolderPath);
    const backupStats = getFolderStats(icloudFolderPath);

    let localFileCount = 0;
    let localTotalBytes = 0;
    let customSavePath: string | null = meta?.customSavePath ?? null;
    const localSavePaths: string[] = [];

    try {
      await Ludusavi.copyConfigFileToUserData();
      await Ludusavi.copyBinaryToUserData();
      const preview = await Ludusavi.getBackupPreview(
        shop,
        objectId,
        winePrefixUsed
      );
      if (preview) {
        if (preview.customBackupPath) {
          customSavePath = preview.customBackupPath;
        }
        const gameEntry = Object.values(preview.games ?? {})[0];
        if (gameEntry?.files) {
          for (const [filePath, info] of Object.entries(gameEntry.files)) {
            if (info.change !== "Removed") {
              localFileCount += 1;
              localTotalBytes += info.bytes || 0;
              const dir = path.dirname(filePath);
              if (!localSavePaths.includes(dir)) localSavePaths.push(dir);
            }
          }
        }
      }
    } catch (err) {
      logger.warn(`[iCloudSave] Preview warning for ${shop}:${objectId}:`, err);
    }

    if (
      localFileCount === 0 &&
      customSavePath &&
      fs.existsSync(customSavePath)
    ) {
      const customStats = getFolderStats(customSavePath);
      localFileCount = customStats.fileCount;
      localTotalBytes = customStats.totalBytes;
      localSavePaths.push(customSavePath);
    }

    return {
      available: status.available,
      writable: status.writable,
      icloudBackupExists: backupStats.fileCount > 0,
      icloudFolderPath,
      lastSyncedAt: meta?.lastSyncedAt ?? null,
      backupFileCount: backupStats.fileCount,
      backupTotalBytes: backupStats.totalBytes,
      localFileCount,
      localTotalBytes,
      localSavePaths: localSavePaths.slice(0, 6),
      customSavePath,
      autoSyncEnabled: game?.automaticCloudSync !== false,
      winePrefixUsed,
    };
  }
}
