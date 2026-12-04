import fs from "node:fs";
import path from "node:path";
import type { GameShop, ICloudGameSaveInfo } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { Ludusavi } from "../ludusavi";
import { logger } from "../logger";
import { ICloudSaveServiceLayer1 } from "./icloud-save-service-layer-1";
import { isSwitchShop, getSwitchLocalSaveDir, getFolderStats } from "./icloud-save-service-shared";

export class ICloudSaveServiceLayer2 extends ICloudSaveServiceLayer1 {
  public static async backupGameToICloud(
    shop: GameShop,
    objectId: string
  ): Promise<{ ok: boolean; info?: ICloudGameSaveInfo; error?: string }> {
    const status = this.getStatus();
    if (!status.available || !status.writable) {
      return {
        ok: false,
        error: status.error || "iCloud Drive indisponível para escrita.",
      };
    }

    const icloudFolderPath = await this.getGameFolder(shop, objectId);
    const game = await gamesSublevel
      .get(levelKeys.game(shop, objectId))
      .catch(() => undefined);

    if (isSwitchShop(shop)) {
      const titleId = (game?.switchTitleId || objectId).toUpperCase();
      const localSaveDir = getSwitchLocalSaveDir(titleId);
      if (!fs.existsSync(localSaveDir)) {
        return {
          ok: false,
          error: "Nenhum save local encontrado para este jogo de Switch.",
        };
      }
      try {
        fs.mkdirSync(icloudFolderPath, { recursive: true });
        fs.cpSync(localSaveDir, icloudFolderPath, {
          recursive: true,
          force: true,
        });
        const stats = getFolderStats(icloudFolderPath);
        this.writeMetadata(path.dirname(icloudFolderPath), {
          shop,
          objectId,
          title: game?.title || titleId,
          lastSyncedAt: new Date().toISOString(),
          fileCount: stats.fileCount,
          totalBytes: stats.totalBytes,
          customSavePath: null,
        });
        const info = await this.getGameSaveInfo(shop, objectId);
        return { ok: true, info };
      } catch (err) {
        logger.error(`[iCloudSave] Switch backup failed for ${titleId}:`, err);
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Falha ao enviar save de Switch para o iCloud Drive.",
        };
      }
    }

    const winePrefixUsed =
      shop === "mac_native"
        ? null
        : await this.resolveEffectiveWinePrefix(shop, objectId);

    fs.mkdirSync(icloudFolderPath, { recursive: true });

    try {
      await Ludusavi.copyConfigFileToUserData();
      await Ludusavi.copyBinaryToUserData();
      const ludusaviDir = path.join(icloudFolderPath, "ludusavi-backup");
      fs.mkdirSync(ludusaviDir, { recursive: true });
      await Ludusavi.backupGame(
        shop,
        objectId,
        ludusaviDir,
        winePrefixUsed,
        false
      );

      const prevMeta = this.readMetadata(icloudFolderPath);
      const customPath = prevMeta?.customSavePath;
      if (customPath && fs.existsSync(customPath)) {
        const customDest = path.join(icloudFolderPath, "custom-save");
        fs.rmSync(customDest, { recursive: true, force: true });
        fs.cpSync(customPath, customDest, { recursive: true });
      }

      const stats = getFolderStats(icloudFolderPath);
      this.writeMetadata(icloudFolderPath, {
        shop,
        objectId,
        title: game?.title || objectId,
        lastSyncedAt: new Date().toISOString(),
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
        customSavePath: customPath ?? null,
      });

      const info = await this.getGameSaveInfo(shop, objectId);
      return { ok: true, info };
    } catch (err) {
      logger.error(`[iCloudSave] Backup failed for ${shop}:${objectId}:`, err);
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Falha ao enviar save para o iCloud Drive.",
      };
    }
  }

  public static async restoreGameFromICloud(
    shop: GameShop,
    objectId: string
  ): Promise<{ ok: boolean; info?: ICloudGameSaveInfo; error?: string }> {
    const status = this.getStatus();
    if (!status.available) {
      return {
        ok: false,
        error: status.error || "iCloud Drive não disponível.",
      };
    }

    const icloudFolderPath = await this.getGameFolder(shop, objectId);
    if (!fs.existsSync(icloudFolderPath)) {
      return {
        ok: false,
        error: "Nenhum backup encontrado no iCloud Drive para este jogo.",
      };
    }

    if (isSwitchShop(shop)) {
      const game = await gamesSublevel
        .get(levelKeys.game(shop, objectId))
        .catch(() => undefined);
      const titleId = (game?.switchTitleId || objectId).toUpperCase();
      const localSaveDir = getSwitchLocalSaveDir(titleId);
      try {
        fs.mkdirSync(localSaveDir, { recursive: true });
        fs.cpSync(icloudFolderPath, localSaveDir, {
          recursive: true,
          force: true,
        });
        const info = await this.getGameSaveInfo(shop, objectId);
        return { ok: true, info };
      } catch (err) {
        logger.error(`[iCloudSave] Switch restore failed for ${titleId}:`, err);
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Falha ao restaurar save de Switch do iCloud Drive.",
        };
      }
    }

    const winePrefixUsed =
      shop === "mac_native"
        ? null
        : await this.resolveEffectiveWinePrefix(shop, objectId);
    const ludusaviDir = path.join(icloudFolderPath, "ludusavi-backup");
    const customSrc = path.join(icloudFolderPath, "custom-save");
    const meta = this.readMetadata(icloudFolderPath);

    try {
      await Ludusavi.copyConfigFileToUserData();
      await Ludusavi.copyBinaryToUserData();

      let restored = false;
      if (fs.existsSync(ludusaviDir)) {
        await Ludusavi.restoreGame(shop, objectId, ludusaviDir, winePrefixUsed);
        restored = true;
      }

      if (meta?.customSavePath && fs.existsSync(customSrc)) {
        fs.mkdirSync(meta.customSavePath, { recursive: true });
        fs.cpSync(customSrc, meta.customSavePath, {
          recursive: true,
          force: true,
        });
        restored = true;
      }

      if (!restored) {
        return {
          ok: false,
          error: "Pasta do backup no iCloud Drive está vazia.",
        };
      }

      const info = await this.getGameSaveInfo(shop, objectId);
      return { ok: true, info };
    } catch (err) {
      logger.error(`[iCloudSave] Restore failed for ${shop}:${objectId}:`, err);
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Falha ao restaurar save do iCloud Drive.",
      };
    }
  }

  public static async setCustomSavePath(
    shop: GameShop,
    objectId: string,
    customPath: string | null
  ): Promise<ICloudGameSaveInfo> {
    await Ludusavi.copyConfigFileToUserData();
    await Ludusavi.addCustomGame(objectId, customPath);

    const icloudFolderPath = await this.getGameFolder(shop, objectId);
    const game = await gamesSublevel
      .get(levelKeys.game(shop, objectId))
      .catch(() => undefined);
    const prev = this.readMetadata(icloudFolderPath);
    const stats = getFolderStats(icloudFolderPath);

    if (this.getStatus().writable) {
      this.writeMetadata(icloudFolderPath, {
        shop,
        objectId,
        title: game?.title || objectId,
        lastSyncedAt: prev?.lastSyncedAt || "",
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
        customSavePath: customPath,
      });
    }

    return this.getGameSaveInfo(shop, objectId);
  }
}
