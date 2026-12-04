import { gamesSublevel, levelKeys } from "@main/level";
import type {
  ApplyFixResult,
  GameFixStatus,
  GameShop,
} from "@types";
import { logger } from "@main/services/logger";
import { updateGameRecord } from "@main/services/game-record-updater";
import { findCuratedFix } from "./game-fix-catalog";
import {
  detectGameLocations,
  rollbackFixFiles,
} from "./game-fix-installer";
import {
  CuratedCatalogFixProvider,
  CustomZipFixProvider,
} from "./fix-provider";

export class GameFixService {
  private static curatedProvider = new CuratedCatalogFixProvider();
  private static customZipProvider = new CustomZipFixProvider();

  public static async getStatus(
    shop: GameShop,
    objectId: string
  ): Promise<GameFixStatus> {
    const gameKey = levelKeys.game(shop, objectId);
    const game = await gamesSublevel.get(gameKey);

    if (!game) {
      return {
        hasFixApplied: false,
        hasBackup: false,
        gameDirectory: null,
        detectedBinaryPath: null,
        isCrossOverBottle: false,
      };
    }

    const locations = detectGameLocations(game);
    const availableCurated = findCuratedFix(objectId, game.title);

    return {
      hasFixApplied: Boolean(game.hasOnlineFix),
      donorAppId: game.onlineFixDonorAppId ?? (game.hasOnlineFix ? 480 : undefined),
      fixSource: game.onlineFixSource,
      fixAppliedAt: game.onlineFixAppliedAt,
      hasBackup: locations?.hasBackup ?? false,
      gameDirectory: locations?.gameDir ?? null,
      detectedBinaryPath: locations?.steamApiDllPath ?? null,
      isCrossOverBottle: locations?.isCrossOverBottle ?? false,
      bottleName: locations?.bottleName,
      availableCuratedFix: availableCurated,
    };
  }

  public static async applyCuratedFix(
    shop: GameShop,
    objectId: string,
    _fixId?: string
  ): Promise<ApplyFixResult> {
    const gameKey = levelKeys.game(shop, objectId);
    const game = await gamesSublevel.get(gameKey);

    if (!game) {
      throw new Error(`Jogo não encontrado na biblioteca: ${objectId}`);
    }

    const result = await this.curatedProvider.apply(game, { fixId: _fixId });

    await updateGameRecord(gameKey, {
      hasOnlineFix: true,
      onlineFixDonorAppId: result.donorAppId,
      onlineFixAppliedAt: new Date().toISOString(),
      onlineFixSource: "curated",
    });

    return result;
  }

  public static async applyCustomZipFix(
    shop: GameShop,
    objectId: string,
    zipPath: string
  ): Promise<ApplyFixResult> {
    const gameKey = levelKeys.game(shop, objectId);
    const game = await gamesSublevel.get(gameKey);

    if (!game) {
      throw new Error(`Jogo não encontrado na biblioteca: ${objectId}`);
    }

    const result = await this.customZipProvider.apply(game, { zipPath });

    await updateGameRecord(gameKey, {
      hasOnlineFix: true,
      onlineFixDonorAppId: result.donorAppId,
      onlineFixAppliedAt: new Date().toISOString(),
      onlineFixSource: "custom_zip",
    });

    return result;
  }

  public static async rollbackFix(
    shop: GameShop,
    objectId: string
  ): Promise<{ success: boolean; message: string }> {
    const gameKey = levelKeys.game(shop, objectId);
    const game = await gamesSublevel.get(gameKey);

    if (!game) {
      throw new Error(`Jogo não encontrado na biblioteca: ${objectId}`);
    }

    const locations = detectGameLocations(game);
    if (locations) {
      await rollbackFixFiles(locations);
    }

    await updateGameRecord(gameKey, {
      hasOnlineFix: false,
      onlineFixDonorAppId: undefined,
      onlineFixAppliedAt: undefined,
      onlineFixSource: undefined,
    });

    logger.info(
      `[GameFixService] Fix revertido e arquivos originais restaurados para ${game.title}`
    );

    return {
      success: true,
      message: "Arquivos originais restaurados com sucesso.",
    };
  }
}
