import { AntiCheatService, type AntiCheatInfo } from "../compatibility/anticheat-service";
import { DepotDownloaderService } from "./depot-downloader-service";
import { EpicDownloadService } from "./epic-download-service";
import { GogDownloadService } from "./gog-download-service";
import { downloadWithGogdl } from "./gogdl-cli";
import { logger } from "@main/services/logger";

export type UnifiedStoreShop = "steam" | "epic" | "gog";

export interface UnifiedDownloadRequest {
  shop: UnifiedStoreShop;
  objectId: string;
  title: string;
  installBaseDir?: string;
  forceIgnoreAntiCheat?: boolean;
  preferGogdl?: boolean;
}

export interface UnifiedDownloadResult {
  ok: boolean;
  blockedByAntiCheat?: boolean;
  antiCheat?: AntiCheatInfo;
  backend?: "depotdownloader" | "legendary" | "gogdl" | "gog-http";
  error?: string;
}

export class UnifiedStoreDownloadService {
  public static async start(
    request: UnifiedDownloadRequest
  ): Promise<UnifiedDownloadResult> {
    const antiCheat = AntiCheatService.check({
      appId: request.shop === "steam" ? request.objectId : undefined,
      title: request.title,
    });

    if (
      process.platform === "darwin" &&
      antiCheat.blocksMac &&
      !request.forceIgnoreAntiCheat
    ) {
      return {
        ok: false,
        blockedByAntiCheat: true,
        antiCheat,
        error: `${antiCheat.label}${antiCheat.antiCheatName ? ` (${antiCheat.antiCheatName})` : ""}`,
      };
    }

    if (request.shop === "steam") {
      const res = await DepotDownloaderService.startSteamDownload({
        appId: request.objectId,
        title: request.title,
      });
      return {
        ok: Boolean(res?.ok),
        antiCheat,
        backend: "depotdownloader",
        error: "error" in res ? res.error : undefined,
      };
    }

    if (request.shop === "epic") {
      const res = await EpicDownloadService.startDownload({
        appName: request.objectId,
        title: request.title,
        installBaseDir: request.installBaseDir,
      });
      return {
        ok: Boolean(res?.ok),
        antiCheat,
        backend: "legendary",
        error: res?.error,
      };
    }

    if (request.shop === "gog") {
      if (request.preferGogdl && request.installBaseDir) {
        try {
          const result = await downloadWithGogdl({
            gameId: request.objectId,
            installPath: request.installBaseDir,
            platform: "windows",
          });
          if (result.code === 0) {
            return { ok: true, antiCheat, backend: "gogdl" };
          }
          logger.warn(
            `[UnifiedStoreDownload] gogdl exited with code ${result.code}, falling back to GogDownloadService`
          );
        } catch (err) {
          logger.warn(
            `[UnifiedStoreDownload] gogdl unavailable, falling back to GogDownloadService:`,
            err
          );
        }
      }

      const res = await GogDownloadService.startDownload({
        gameId: request.objectId,
        title: request.title,
        installBaseDir: request.installBaseDir,
      });
      return {
        ok: Boolean(res?.ok),
        antiCheat,
        backend: "gog-http",
        error: res && "error" in res ? res.error : undefined,
      };
    }

    return { ok: false, error: `Loja não suportada: ${request.shop}` };
  }
}
